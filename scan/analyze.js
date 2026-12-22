// Repository scan: GitHub history -> a compact, anonymised result the browser turns into an engine graph.
// Privacy: author emails are read from commit objects only to tell people apart. They are never copied into the
// result, never logged and never stored. People are "Contributor N" (numbered by commit count). Real display names are
// included only when the caller passes names:true (the website's "show names" switch), and never in the saved examples.
import { lsRefs, fetchHistory, ScanError } from './gitclient.js';
import { walkHistory, listFiles } from './history.js';
import { classifyPath, isBot, identityKey } from './classify.js';

export const SCAN_VERSION = 1;
export const HALF_LIFE_DAYS = 365; // a change counts half as much for every year that has passed (HEURISTIC)
const DAY = 86400;
const isoDay = ts => new Date(ts * 1000).toISOString().slice(0, 10);
const r3 = x => Math.round(x * 1000) / 1000;

/** Pure: objects from a history fetch -> scan result. */
export function analyzeHistory({ objects, head, shallow = new Set(), repo, branch = null, depth = null, names = false, maxFiles = 5000, bulkLimit = 250, now = Date.now() / 1000 }) {
  const commitObj = objects.get(head);
  if (!commitObj || commitObj.type !== 'commit') throw new ScanError('github', 'HEAD commit missing from the history GitHub sent');

  // --- identities (emails stay in this closure; only indexes leave it)
  const keyToIdx = new Map();
  const nameToKey = new Map();
  const people = []; // { name counts, commits, first, last }
  const identify = (name, email) => {
    if (isBot(name, email)) return -1;
    let key = identityKey(name, email);
    const nm = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (nm.includes(' ')) { if (!nameToKey.has(nm)) nameToKey.set(nm, key); key = nameToKey.get(nm); }
    let i = keyToIdx.get(key);
    if (i === undefined) { i = people.length; keyToIdx.set(key, i); people.push({ names: new Map(), commits: 0, first: Infinity, last: 0 }); }
    return i;
  };

  const keepPath = p => classifyPath(p) !== null;
  const w = walkHistory({ objects, head, shallow, identify, keepPath, bulkLimit });
  const headTree = w.commits.get(head).tree;
  const headFiles = listFiles(w.readTree, headTree, '', []);
  const headPaths = new Set(headFiles.map(f => f.path));
  const classes = new Map();
  for (const f of headFiles) { const c = classifyPath(f.path); if (c) classes.set(f.path, c); }

  const asOfTs = Math.min(now, w.last || now);
  const rows = []; // [path, touches, total weight, lastTs, holds]
  for (const [path, f] of w.files) {
    if (!headPaths.has(path) || !classes.has(path)) continue;
    const per = new Map();
    let last = 0;
    for (const [p, ts] of f.events) {
      const age = Math.max(0, (asOfTs - ts) / DAY);
      per.set(p, (per.get(p) || 0) + 0.5 ** (age / HALF_LIFE_DAYS));
      if (ts > last) last = ts;
    }
    let total = 0;
    for (const v of per.values()) total += v;
    rows.push({ path, touches: f.events.length, total, last, per });
  }
  // Authors' names are only needed for the optional "show names" switch; counted once, from the walk's commits.
  if (names) {
    for (const c of w.commits.values()) {
      const i = identify(c.name, c.email);
      if (i < 0) continue;
      people[i].names.set(c.name, (people[i].names.get(c.name) || 0) + 1);
    }
  }
  // Commits per person (attributed ones only: non-merge, non-bulk, with a parent in the window).
  const commitCounts = people.map(() => 0);
  for (const c of w.commits.values()) {
    if (c.parents.length !== 1 || !w.commits.has(c.parents[0])) continue;
    const i = identify(c.name, c.email);
    if (i < 0) continue;
    commitCounts[i]++;
    if (c.ts < people[i].first) people[i].first = c.ts;
    if (c.ts > people[i].last) people[i].last = c.ts;
  }

  // --- keep the busiest files if there are too many
  rows.sort((a, b) => b.total - a.total || (a.path < b.path ? -1 : 1));
  const dropped = Math.max(0, rows.length - maxFiles);
  const kept = rows.slice(0, maxFiles).sort((a, b) => (a.path < b.path ? -1 : 1));
  const fileIdx = new Map(kept.map((r, i) => [r.path, i]));

  // --- people only appear if they hold something; ranked by commits, then by how many files they touched
  const touchedFiles = people.map(() => 0);
  for (const r of kept) for (const p of r.per.keys()) touchedFiles[p]++;
  const order = people.map((_, i) => i).filter(i => touchedFiles[i] > 0).sort((a, b) => commitCounts[b] - commitCounts[a] || touchedFiles[b] - touchedFiles[a] || a - b);
  const newIdx = new Map(order.map((old, n) => [old, n]));
  const outPeople = order.map((old, n) => {
    const p = people[old];
    const o = { id: `c${n + 1}`, label: `Contributor ${n + 1}`, commits: commitCounts[old], files: touchedFiles[old], first: p.first === Infinity ? null : isoDay(p.first), last: p.last ? isoDay(p.last) : null };
    if (names && p.names.size) o.name = [...p.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return o;
  });

  const holds = [];
  const outFiles = kept.map((r, i) => {
    const list = [...r.per.entries()].map(([p, v]) => [newIdx.get(p), v / r.total]).filter(([p, s]) => p !== undefined && s >= 0.04)
      .sort((a, b) => b[1] - a[1]).slice(0, 4);
    // Weights are shares of the file's recency-weighted activity, so they add up to about 1 and survive rounding.
    for (const [p, s] of list) holds.push([i, p, r3(s)]);
    const c = classes.get(r.path);
    return { p: r.path, k: c.kind, ...(c.lang ? { l: c.lang } : {}), t: r.touches, d: Math.max(0, Math.round((asOfTs - r.last) / DAY)), w: r3(r.total) };
  });

  // --- files that change together (co-change coupling): used to find who could cover a file, never to claim a dependency
  const touches = outFiles.map(f => f.t);
  const co = [];
  const perFile = new Map();
  for (const [k, n] of w.pairs) {
    if (n < 3) continue;
    const [a0, b0] = k.split('\0');
    const a = fileIdx.get(w.resolve(a0)); const b = fileIdx.get(w.resolve(b0));
    if (a === undefined || b === undefined || a === b) continue;
    const j = n / (touches[a] + touches[b] - n);
    if (j < 0.2) continue;
    co.push([Math.min(a, b), Math.max(a, b), n, r3(j)]);
  }
  co.sort((x, y) => y[3] - x[3] || y[2] - x[2]);
  const cnt = new Map();
  const coKept = [];
  for (const e of co) {
    if ((cnt.get(e[0]) || 0) >= 6 || (cnt.get(e[1]) || 0) >= 6) continue;
    cnt.set(e[0], (cnt.get(e[0]) || 0) + 1); cnt.set(e[1], (cnt.get(e[1]) || 0) + 1);
    coKept.push([e[0], e[1], e[2]]);
  }

  const untouched = [...classes.keys()].filter(p => !w.files.has(p)).length;
  return {
    v: SCAN_VERSION,
    repo: { owner: repo?.owner ?? null, name: repo?.repo ?? null, branch, head: head.slice(0, 7) },
    window: {
      commits: w.stats.commits, attributed: w.stats.attributed, since: w.first ? isoDay(w.first) : null, until: w.last ? isoDay(w.last) : null,
      asOf: isoDay(asOfTs), depth, truncated: shallow.size > 0 || w.stats.boundary > 0,
      merges: w.stats.merges, bulk: w.stats.bulk, bots: w.stats.bots, renames: w.stats.renames, bulkLimit,
    },
    stats: { filesAtHead: headFiles.length, filesConsidered: classes.size, filesWithHistory: rows.length, filesShown: kept.length, filesDropped: dropped, filesUntouched: untouched, people: outPeople.length },
    people: outPeople, files: outFiles, holds, co: coKept, deps: [],
    depsInfo: null,
    halfLifeDays: HALF_LIFE_DAYS,
  };
}

/** Network: scan one public repository. onProgress({ stage, ... }) reports real steps. */
export async function analyzeRepo(ref, { depth = 400, names = false, maxFiles = 5000, onProgress = () => {}, fetchImpl, signal, now } = {}) {
  const net = { fetchImpl, signal };
  onProgress({ stage: 'refs', message: 'Asking GitHub for the default branch' });
  const { head, branch } = await lsRefs(ref, net);
  let h = null;
  let used = depth;
  const attempts = [...new Set([depth, Math.max(60, Math.round(depth / 3)), 40])];
  for (const d of attempts) {
    used = d;
    onProgress({ stage: 'download', message: `Downloading the newest ${d} commits (no file contents)`, depth: d });
    try { h = await fetchHistory(ref, head, { depth: d, ...net }); break; } catch (e) { if (e.code !== 'too_large' || d === attempts[attempts.length - 1]) throw e; }
  }
  onProgress({ stage: 'analyse', message: `Reading ${h.objectCount.toLocaleString('en')} git objects`, bytes: h.packBytes });
  const result = analyzeHistory({ objects: h.objects, head, shallow: h.shallow, repo: ref, branch, depth: used, names, maxFiles, now });
  result.fetch = { packBytes: h.packBytes, objects: h.objectCount, requestedDepth: depth, usedDepth: used };
  return result;
}
