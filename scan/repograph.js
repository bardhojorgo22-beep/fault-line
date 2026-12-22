// Scan result -> engine graph (the same cascade engine the Jira app uses), plus repository summaries.
// Pure and dependency-free, so the browser, the server and the tests all run the same code.
//
// Mapping (HEURISTICS, written down in docs/REPO-MODEL.md):
//   person            = a contributor (anonymised label unless names are shown)
//   work item         = a file with history
//   "assignee" edge   = the person is an AUTHOR of the file (degree of authorship, see doa.js); weight = DOA
//   "touched" edge    = has changed the file without being an author: a backup candidate, never a holder
//   "relates" edge    = files that keep changing in the same commits, or a file and the most shared files in its folder
//   "depends_on" edge = file A imports file B
//   priority          = how active the file is compared with the rest, code counting more than tests, docs and config
//   due dates         = none (a repository has no deadlines), so nothing is ever "missing a due date"
import { truckFactorOf } from './doa.js';

export const REPO_VOCAB = Object.freeze({ assignee: 'author', touched: 'earlier changes' });
/** Engine settings for repositories: an import of an unmaintained file is slowed (6 days, 2 less per step), not stopped. */
export const REPO_CONFIG = Object.freeze({ stallSpreadDays: 6, dependencySlackDays: 2 });

export const KIND_WEIGHT = Object.freeze({ code: 1, test: 0.5, config: 0.6, docs: 0.4, other: 0.5 });
const PRIORITY_BANDS = [['Highest', 0.10], ['High', 0.25], ['Medium', 0.55], ['Low', 0.80], ['Lowest', 1]];

export const folderOf = path => { const i = path.lastIndexOf('/'); return i < 0 ? '(root)' : path.slice(0, i); };
export const topDirOf = path => { const i = path.indexOf('/'); return i < 0 ? '(root)' : path.slice(0, i); };
export const importanceOf = f => (f.r * 3 + f.t) * (KIND_WEIGHT[f.k] ?? 0.5);

/** Per file: the authors (person indexes) and every person who changed it. */
export function fileIndex(scan) {
  const authors = scan.files.map(() => []);
  const touched = scan.files.map(() => []); // non-authors
  for (const [f, p, doa, dl] of scan.authors) authors[f].push({ p, doa, dl });
  for (const [f, p, dl] of scan.others) touched[f].push({ p, dl });
  return { authors, touched };
}

export function priorities(scan) {
  const order = scan.files.map((_, i) => i).sort((a, b) => importanceOf(scan.files[b]) - importanceOf(scan.files[a]) || a - b);
  const prio = new Array(scan.files.length);
  order.forEach((fi, rank) => { prio[fi] = PRIORITY_BANDS.find(([, hi]) => (rank + 1) / order.length <= hi)[0]; });
  return prio;
}

export function toEngineGraph(scan, { showNames = false } = {}) {
  const people = scan.people.map(p => ({ id: p.id, name: showNames && p.name ? p.name : p.label, teamId: null, vendorId: null }));
  const pid = i => scan.people[i].id;
  const prio = priorities(scan);
  const workItems = scan.files.map((f, i) => ({
    id: `f${i}`, key: f.p, title: f.p, project: topDirOf(f.p), priority: prio[i], status: 'in_progress', dueDate: null, remainingDays: 3,
  }));
  const { authors, touched } = fileIndex(scan);
  const edges = [];
  let n = 0;
  const add = (type, from, to, weight = 1) => edges.push({ id: `e${n++}`, type, from, to, weight });
  scan.files.forEach((_, i) => {
    if (authors[i].length) {
      for (const a of authors[i]) add('assignee', pid(a.p), `f${i}`, a.doa);
      for (const t of touched[i]) add('touched', pid(t.p), `f${i}`, Math.min(t.dl, 20));
    } else {
      // Nobody qualifies as author: knowledge is spread. Those who changed it most share it, so no one person holds it.
      for (const t of touched[i]) add('assignee', pid(t.p), `f${i}`, 1);
    }
  });
  const related = new Set();
  const relate = (a, b) => { const k = a < b ? `${a}:${b}` : `${b}:${a}`; if (a !== b && !related.has(k)) { related.add(k); add('relates', `f${a}`, `f${b}`); } };
  for (const [a, b] of scan.co || []) relate(a, b);
  // Each folder's most shared files stand in for "people who work in this folder".
  const folders = new Map();
  scan.files.forEach((f, i) => { const d = folderOf(f.p); if (!folders.has(d)) folders.set(d, []); folders.get(d).push(i); });
  for (const list of folders.values()) {
    if (list.length < 2) continue;
    const hubs = [...list].sort((a, b) => (authors[b].length + touched[b].length) - (authors[a].length + touched[a].length) || a - b).slice(0, 3);
    for (const i of list) for (const h of hubs) relate(i, h);
  }
  for (const [from, to] of scan.deps || []) add('depends_on', `f${from}`, `f${to}`);
  return {
    meta: { version: 1, source: 'repo', label: scan.repo.owner ? `${scan.repo.owner}/${scan.repo.name}` : 'repository', asOf: scan.window.asOf, vocab: REPO_VOCAB },
    people, teams: [], vendors: [], workItems, docs: [], edges,
  };
}

/** Repository numbers for the Briefing, from the scan only. "Sole" means exactly one person is the file's author. */
export function repoSummary(scan) {
  const { authors } = fileIndex(scan);
  const files = scan.files.length;
  const sole = scan.people.map(() => []);
  let noAuthor = 0;
  authors.forEach((list, i) => { if (list.length === 1) sole[list[0].p].push(i); else if (!list.length) noAuthor++; });
  const soleFiles = sole.reduce((s, l) => s + l.length, 0);
  const soleInactive = sole.reduce((s, l, p) => s + (scan.people[p].inactive ? l.length : 0), 0);
  const tf = truckFactorOf(authors.map(l => l.map(a => a.p)));
  const ranked = scan.people.map((p, i) => ({ p: i, id: p.id, sole: sole[i].length, soleWeight: sole[i].reduce((s, f) => s + importanceOf(scan.files[f]), 0), authored: p.authored, inactive: p.inactive }))
    .filter(x => x.sole || x.authored).sort((a, b) => b.soleWeight - a.soleWeight || b.sole - a.sole || b.authored - a.authored || a.p - b.p);
  return {
    files, people: scan.people.length, soleFiles, soleShare: files ? soleFiles / files : 0, soleInactive, noAuthor,
    truckFactor: tf.factor, truckRemoved: tf.removed.map(i => scan.people[i].id), covered: authors.filter(l => l.length).length,
    soleByPerson: sole, ranked,
  };
}
