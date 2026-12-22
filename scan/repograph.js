// Scan result -> engine graph (the same cascade engine the Jira app uses), plus repo-level summaries.
// Pure and dependency-free, so the browser, the server and the tests all run the same code.
//
// Mapping (all HEURISTICS, written down in docs/REPO-MODEL.md):
//   person            = a contributor (anonymised label unless names are shown)
//   work item         = a file that has history in the scanned window
//   "assignee" edge   = the person made recent changes to the file; weight = their share of the file's
//                       recency-weighted change activity. A person only counts as a holder of a file when that share is at
//                       least `minShare` (default 15%), so a one-line typo fix is not "knowing" the file.
//   "relates" edge    = two files that keep changing in the same commits (co-change): used to find who could cover a file
//   "depends_on" edge = file A imports file B (resolved imports only): a file whose maintainers are gone stalls what imports it
//   priority          = how active the file is compared with the rest (top 10% Highest ... bottom 25% Lowest)
//   due dates         = none (a repository has no deadlines), so nothing is ever "missing a due date" here

export const REPO_VOCAB = Object.freeze({ assignee: 'committer', reporter: 'creator', commenter: 'reviewer' });
export const DEFAULT_MIN_SHARE = 0.15;

const PRIORITY_BANDS = [['Highest', 0.10], ['High', 0.25], ['Medium', 0.55], ['Low', 0.80], ['Lowest', 1]];

export function dirOf(path) {
  const i = path.indexOf('/');
  return i < 0 ? '(root)' : path.slice(0, i);
}

export function toEngineGraph(scan, { minShare = DEFAULT_MIN_SHARE, showNames = false } = {}) {
  const people = scan.people.map(p => ({ id: p.id, name: showNames && p.name ? p.name : p.label, teamId: null, vendorId: null }));
  // Priority from activity rank.
  const order = scan.files.map((f, i) => i).sort((a, b) => scan.files[b].w - scan.files[a].w || a - b);
  const prio = new Array(scan.files.length);
  order.forEach((fi, rank) => {
    const q = (rank + 1) / order.length;
    prio[fi] = PRIORITY_BANDS.find(([, hi]) => q <= hi)[0];
  });
  const workItems = scan.files.map((f, i) => ({
    id: `f${i}`, key: f.p, title: f.p, project: dirOf(f.p), priority: prio[i], status: 'in_progress', dueDate: null, remainingDays: 3,
  }));
  const edges = [];
  let n = 0;
  // Holders: everyone at or above minShare; always the top person, so no file is left without a holder.
  const byFile = new Map();
  for (const [fi, pi, share] of scan.holds) {
    if (!byFile.has(fi)) byFile.set(fi, []);
    byFile.get(fi).push([pi, share]);
  }
  for (const [fi, list] of byFile) {
    list.sort((a, b) => b[1] - a[1]);
    list.forEach(([pi, share], k) => {
      if (k > 0 && share < minShare) return;
      edges.push({ id: `h${n++}`, type: 'assignee', from: scan.people[pi].id, to: `f${fi}`, weight: Math.max(0.01, share) });
    });
  }
  for (const [a, b] of scan.co || []) edges.push({ id: `r${n++}`, type: 'relates', from: `f${a}`, to: `f${b}`, weight: 1 });
  for (const [from, to] of scan.deps || []) edges.push({ id: `d${n++}`, type: 'depends_on', from: `f${from}`, to: `f${to}`, weight: 1 });
  return {
    meta: { version: 1, source: 'repo', label: scan.repo.owner ? `${scan.repo.owner}/${scan.repo.name}` : 'repository', asOf: scan.window.asOf, vocab: REPO_VOCAB },
    people, teams: [], vendors: [], workItems, docs: [], edges,
  };
}

/** Holders of every file at the given threshold: Map fileId -> [personId...] (strongest first). */
export function holdersByFile(graph) {
  const m = new Map();
  for (const e of graph.edges) {
    if (e.type !== 'assignee') continue;
    if (!m.has(e.to)) m.set(e.to, []);
    m.get(e.to).push(e.from);
  }
  return m;
}

/**
 * Truck factor under this model: the fewest people whose departure leaves at least half of the files with no holder
 * (greedy: always remove the person who orphans the most files). Returns { factor, order: [personId...], orphanedShare }.
 */
export function truckFactor(graph, { share = 0.5 } = {}) {
  const holders = holdersByFile(graph);
  const total = graph.workItems.length || 1;
  const left = new Map([...holders].map(([f, hs]) => [f, new Set(hs)]));
  const gone = [];
  const alive = new Set(graph.people.map(p => p.id));
  let orphaned = graph.workItems.filter(w => !left.has(w.id)).length;
  while (orphaned / total < share && alive.size) {
    const gain = new Map();
    for (const [, hs] of left) if (hs.size === 1) { const [p] = hs; gain.set(p, (gain.get(p) || 0) + 1); }
    let best = null;
    for (const [p, g] of gain) if (!best || g > best[1] || (g === best[1] && p < best[0])) best = [p, g];
    if (!best) break; // nobody holds anything alone any more: removing one more person orphans nothing
    gone.push(best[0]); alive.delete(best[0]);
    for (const [f, hs] of left) { hs.delete(best[0]); if (!hs.size) { left.delete(f); orphaned++; } }
  }
  return { factor: orphaned / total >= share ? gone.length : null, order: gone, orphanedShare: orphaned / total };
}

/** Repo-level numbers for the Briefing, from the graph and the scan only (nothing is invented). */
export function repoSummary(graph, scan) {
  const holders = holdersByFile(graph);
  const files = graph.workItems.length;
  const alone = new Map(); // person -> files only they hold
  for (const [f, hs] of holders) if (hs.length === 1) alone.set(hs[0], (alone.get(hs[0]) || 0) + 1);
  const aloneTotal = [...alone.values()].reduce((s, v) => s + v, 0);
  const personIdx = new Map(scan.people.map((p, i) => [p.id, i]));
  const asOf = Date.parse(scan.window.asOf);
  const inactive = pid => { const l = scan.people[personIdx.get(pid)]?.last; return l ? (asOf - Date.parse(l)) / 86400000 > 365 : false; };
  let heldOnlyByInactive = 0;
  for (const [, hs] of holders) if (hs.length && hs.every(inactive)) heldOnlyByInactive++;
  const tf = truckFactor(graph);
  const top = [...alone.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || null;
  return {
    files, people: graph.people.length, aloneFiles: aloneTotal, aloneShare: files ? aloneTotal / files : 0,
    topAlone: top ? { personId: top[0], files: top[1] } : null,
    heldOnlyByInactive, truckFactor: tf.factor, truckOrder: tf.order, truckOrphanedShare: tf.orphanedShare,
    aloneByPerson: Object.fromEntries(alone),
  };
}
