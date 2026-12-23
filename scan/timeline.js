// How concentration changed: for each year, the commits made by then are replayed in the same order and with the same
// authorship rules as today's numbers, so the last year equals them.
import { fileAuthorship, truckFactorOf } from './doa.js';

const yearOf = ts => new Date(ts * 1000).getUTCFullYear();
const EARLIEST = Date.UTC(1980, 0, 1) / 1000; // earlier dates are broken clocks
// Each year is a replay of the whole history, and one commit dated far ahead used to ask for thousands of them.
const MAX_YEARS = 100;

/**
 * log: [{ ts, who (-1 = bot), changes: [[path, 'A'|'M'|'D']] }] for every non-merge commit.
 * keep(path) -> whether the file is counted.
 * existing(year, isLast) -> the paths that existed then (from the real tree), or null to rely on the replay.
 * Returns [{ year, files, soleShare, truckFactor, people }] - people = authors of at least one file then.
 */
export function timeline(log, { keep = () => true, existing = () => null } = {}) {
  let start = Infinity; let end = -Infinity;
  for (const c of log) if (c.ts >= EARLIEST) { if (c.ts < start) start = c.ts; if (c.ts > end) end = c.ts; }
  if (start === Infinity) return [];
  const out = [];
  const last = Math.min(yearOf(end), yearOf(start) + MAX_YEARS - 1);
  for (let year = yearOf(start); year <= last; year++) {
    const isLast = year === last;
    const before = Date.UTC(year + 1, 0, 1) / 1000;
    const files = new Map(); // path -> { creator, changes, gone }
    for (const c of log) { // log is oldest first by the commit graph
      if (!isLast && c.ts >= before) continue;
      for (const [path, status] of c.changes) {
        if (!keep(path)) continue;
        let f = files.get(path);
        if (status === 'D') { if (f) f.gone = true; continue; }
        if (!f || (status === 'A' && f.gone)) files.set(path, f = { creator: -1, changes: new Map(), gone: false });
        if (status === 'A' && !f.changes.size && f.creator < 0) f.creator = c.who;
        f.gone = false;
        if (c.who >= 0) f.changes.set(c.who, (f.changes.get(c.who) || 0) + 1);
      }
    }
    const paths = existing(year, isLast);
    const alive = paths ? paths.map(p => files.get(p)).filter(Boolean) : [...files.values()].filter(f => !f.gone);
    const sets = [];
    const people = new Set();
    let sole = 0;
    for (const f of alive) {
      if (!f.changes.size) continue;
      const authors = fileAuthorship(f.changes, f.creator).filter(r => r.author).map(r => r.person);
      sets.push(authors);
      if (authors.length === 1) sole++;
      for (const p of authors) people.add(p);
    }
    if (sets.length) out.push({ year, files: sets.length, soleShare: Math.round((sole / sets.length) * 1000) / 1000, truckFactor: truckFactorOf(sets).factor, people: people.size });
  }
  return out;
}
