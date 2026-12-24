// What one contributor holds alone, ranked by how much it would hurt to lose: a HEURISTIC from git history and imports.
// Pure: the scan result, the walked history and the order of people go in. No file contents, no model.
import { fileIndex, folderOf, KIND_WEIGHT } from './repograph.js';

/**
 * Points for one file. Code imported by many, changed lately and known to nobody else comes first. Tests, config and
 * docs count for less, with the same weights as the map.
 */
export const RISK = Object.freeze({ perImporter: 2, importersMax: 10, changesMax: 10, nobodyElse: 8, barely: 4, barelyMax: 2 });
export const TOP = 12;
export const READ = 6; // of those, the files to read in the first week: the page lists them, and the agent is told them
const FOLDERS = 4;

// Example and benchmark code is not what breaks the product, and a tool's settings file is settings in any language.
const EXAMPLE = /(^|\/)(examples?|samples?|benchmarks?|bench)\//i;
const SETTINGS = /\.config\.[cm]?[jt]s$/i;
export const kindOf = f => (EXAMPLE.test(f.p) ? 'example' : SETTINGS.test(f.p) ? 'config' : f.k);
export const weightOf = kind => (kind === 'example' ? KIND_WEIGHT.docs : KIND_WEIGHT[kind] ?? 0.5);

/** others: how many other people ever changed it. best: the most changes by one of them who is still active. */
export function riskScore({ kind, importedBy, changesYear, others, best }) {
  const known = others === 0 ? RISK.nobodyElse : best <= RISK.barelyMax ? RISK.barely : 0;
  const points = RISK.perImporter * Math.min(importedBy, RISK.importersMax) + Math.min(changesYear, RISK.changesMax) + known;
  return Math.round(points * weightOf(kind) * 10) / 10;
}

/**
 * scan: analyzeRepo's result; walk and order: what its `inspect` hook hands over; who: index into scan.people.
 * include: paths to describe even when they rank below the top (the files a brief talks about).
 */
export function holdings(scan, walk, order, who, { top = TOP, include = [] } = {}) {
  const newIndex = new Map(order.map((old, n) => [old, n]));
  const { authors } = fileIndex(scan);
  const importedBy = scan.files.map(() => 0);
  for (const [, to] of scan.deps || []) importedBy[to]++;

  const rows = [];
  scan.files.forEach((f, i) => {
    if (authors[i].length !== 1 || authors[i][0].p !== who) return;
    // Everyone who changed it, from the history itself: the scan result keeps only three of them per file.
    let others = 0; let second = null;
    for (const [old, changes] of walk.files.get(f.p)?.changes || []) {
      const p = newIndex.get(old);
      if (p === undefined || p === who) continue;
      others++;
      if (!scan.people[p].inactive && (!second || changes > second.changes || (changes === second.changes && p < second.p))) second = { p, changes };
    }
    const row = { path: f.p, kind: kindOf(f), importedBy: importedBy[i], changes: f.t, changesYear: f.r, idleDays: f.d, others };
    row.second = second && { contributor: scan.people[second.p].label, changes: second.changes };
    row.score = riskScore({ ...row, best: second?.changes || 0 });
    rows.push(row);
  });
  rows.sort((a, b) => b.score - a.score || b.importedBy - a.importedBy || b.changesYear - a.changesYear || b.changes - a.changes || (a.path < b.path ? -1 : 1));

  const folders = new Map();
  for (const r of rows) folders.set(folderOf(r.path), (folders.get(folderOf(r.path)) || 0) + 1);
  const wanted = new Set(include);
  return {
    heuristic: true,
    total: rows.length,
    alone: rows.filter(r => !r.others).length, // nobody else has ever changed these
    importsRead: Boolean(scan.depsInfo) && !scan.fetch?.sourcesTruncated, // false: import counts may be too low
    folderCount: folders.size,
    folders: [...folders].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).slice(0, FOLDERS).map(([folder, files]) => ({ folder, files })),
    files: rows.map((r, n) => ({ rank: n + 1, ...r })).filter(r => r.rank <= top || wanted.has(r.path)),
  };
}

/** Every file a brief cites, so that the ranking can say where each one stands. */
export const citedPaths = brief => [...new Set([...(brief?.at_risk || []), ...(brief?.how_it_works || []), ...(brief?.questions || [])]
  .flatMap(x => x.citations || []).filter(c => c.type === 'file').map(c => c.path))];
