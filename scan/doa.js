// Degree of authorship (DOA) and truck factor, after Avelino et al., "A Novel Approach for Estimating Truck Factors"
// (ICPC 2016), as specified in docs/REPO-MODEL.md:
//
//   DOA = 3.293 + 1.098*FA + 0.164*DL - 0.321*ln(1 + AC)
//     FA = 1 if the person created the file (else 0)
//     DL = the person's changes to it (commits that added or modified it)
//     AC = everyone else's changes to it
//   A person is an AUTHOR of a file when DOA >= 3.293 and DOA > 0.75 x the file's highest DOA.
//
// Recency is deliberately NOT part of this score (inactivity is a separate flag).

export const DOA_BASE = 3.293;
export const DOA_FA = 1.098;
export const DOA_DL = 0.164;
export const DOA_AC = 0.321;
export const AUTHOR_NORMALISED = 0.75;

export function doa({ fa, dl, ac }) {
  return DOA_BASE + DOA_FA * (fa ? 1 : 0) + DOA_DL * dl - DOA_AC * Math.log(1 + ac);
}

/**
 * Authors of one file.
 * changes: Map personIdx -> number of changes; creator: personIdx or -1 (unknown, e.g. created by a bot or in a merge).
 * Returns every contributor as { person, dl, ac, fa, doa, share (doa / max doa), author }, strongest first.
 */
export function fileAuthorship(changes, creator = -1) {
  let total = 0;
  for (const n of changes.values()) total += n;
  const rows = [...changes].map(([person, dl]) => {
    const fa = person === creator;
    const ac = total - dl;
    return { person, dl, ac, fa, doa: doa({ fa, dl, ac }) };
  });
  const max = rows.reduce((m, r) => Math.max(m, r.doa), -Infinity);
  for (const r of rows) {
    r.share = max > 0 ? r.doa / max : 0;
    r.author = r.doa >= DOA_BASE - 1e-9 && r.share > AUTHOR_NORMALISED;
  }
  return rows.sort((a, b) => b.doa - a.doa || b.dl - a.dl || a.person - b.person);
}

/**
 * Truck factor: keep removing the person who authors the most files until fewer than half of the files have an author.
 * authorSets: one Set (or array) of authors per file. Returns { factor, removed: [person...], covered, total }.
 * A repository where fewer than half the files have an author to begin with has factor 0.
 */
export function truckFactorOf(authorSets, { threshold = 0.5 } = {}) {
  const total = authorSets.length;
  if (!total) return { factor: 0, removed: [], covered: 0, total };
  const left = authorSets.map(s => new Set(s));
  const removed = [];
  let covered = left.filter(s => s.size).length;
  while (covered / total >= threshold) {
    const count = new Map();
    for (const s of left) for (const p of s) count.set(p, (count.get(p) || 0) + 1);
    if (!count.size) break;
    let best = null;
    for (const [p, n] of count) if (!best || n > best[1] || (n === best[1] && p < best[0])) best = [p, n];
    removed.push(best[0]);
    for (const s of left) if (s.delete(best[0]) && !s.size) covered--;
  }
  return { factor: removed.length, removed, covered, total };
}
