// What the agent can find out about one public repository, and a record of what it has actually been shown. The
// verifier accepts a citation only if the cited thing is real AND was shown to the agent.
import { fileIndex, importanceOf } from '../../../scan/repograph.js';
import { makeScrubber, PEOPLE_FILES } from './scrub.js';
import { commentStart } from './lines.js';

const RAW = 'https://raw.githubusercontent.com';
const MAX_FILE = 400_000;
const MAX_LINES = 140; // per read
const MAX_CHARS = 5000; // per read
export const LINE_CHARS = 400; // prose puts a paragraph on one line
const MIN_LINES = 80; // a narrower request still gets this much: a few lines are rarely enough to explain anything
// What is worth looking at in a long file: definitions, and comments that explain or warn.
const DEFINITION = /^\s*(export\s+)?(default\s+)?((public|private|protected|static|abstract|async|final|pub)\s+)*(function\b|class\b|def\b|fn\b|func\b|interface\b|struct\b|enum\b|impl\b|trait\b|type\s+\w+\s+(struct|interface)\b)|^\s*(export\s+)?(const|let|var)\s+\w+\s*=\s*(async\s*)?(\([^)]*\)|\w+)\s*=>|^\s*(module\.)?[\w$]+(\.[\w$]+)+\s*=\s*(async\s+)?function\b/;
// Languages whose functions often start with no word like "function" or "def". Added by file type, so that every other
// language is read as before.
const BY_TYPE = [
  [/\.(java|cs)$/i, /^\s*(@[\w.]+(\([^)]*\))?\s+)*((public|private|protected|internal|static|final|abstract|synchronized|native|virtual|override|async|sealed|extern|unsafe|partial)\s+)+([\w$.<>\[\],?]+\s+)*[\w$]+(<[^<>()]*>)?\s*\(/],
  [/\.kts?$/i, /^\s*((public|private|internal|protected|override|suspend|inline|open|abstract)\s+)*fun\b/],
  [/\.(c|h|cc|cpp|cxx|hh|hpp|m|mm)$/i, /^(?!(if|for|while|switch|return|else|do|case)\b)[A-Za-z_][\w:<>,]*[\s*&]+([A-Za-z_][\w:<>,]*[\s*&]+)*~?[A-Za-z_][\w:]*\s*\([^;]*$/],
  [/\.rs$/i, /^\s*pub\([^)]*\)\s+((async|unsafe|const)\s+)*(fn|struct|enum|trait|mod)\b|^\s*(pub\s+)?((async|unsafe|const|extern\s+"\w+")\s+)+fn\b/],
];
export function isDefinition(path, line) {
  if (DEFINITION.test(line)) return true;
  return line.length < 300 && BY_TYPE.some(([type, pattern]) => type.test(path) && pattern.test(line));
}
// A comment mark and, somewhere after it, a word that warns or explains. Written as one pattern it tried the words from
// every "#" of a line, and a long line of them took minutes, so the first mark is found and the rest is searched once.
const MARK = /#|\/\/|\/\*|^\s*\*/;
const CAUTION_WORDS = /\b(note|warning|important|hack|workaround|xxx|fixme|todo|careful|beware|because|otherwise|legacy|compat|deprecated)\b/i;
const REASON_WORDS = /\b(note|warning|important|hack|workaround|xxx|fixme|todo|careful|beware|because|otherwise|legacy|compat|deprecated|must|avoid|don'?t|cannot|needed|required|prevent|instead|unless)\b/i;
const DIRECTIVE = /^\s*\.\. (note|warning|deprecated|versionchanged)::/i;
const commented = (line, words) => { const at = line.search(MARK); return at >= 0 && words.test(line.slice(at)); };
export const isCaution = line => commented(line, CAUTION_WORDS);
// The "why": comments that explain or warn, and commits that had to put something right. This is what leaves with a person.
export const isReason = line => commented(line, REASON_WORDS) || DIRECTIVE.test(line);
const PUT_RIGHT = /\b(fix|fixes|fixed|bugfix|revert|reverts|workaround|regression|security|crash|leak|race|deadlock|broken)\b/i;
const NOTES = 14;
const isoDay = ts => new Date(ts * 1000).toISOString().slice(0, 10);

export class ToolError extends Error {
  constructor(code, message) { super(message); this.name = 'ToolError'; this.code = code; }
}

/** ref: { owner, repo }; the rest is what analyzeRepo's `inspect` hook hands over, plus its result. */
/**
 * The next few lines of code under line n (1-based), as [number, text]. A definition says what exists; what it does is
 * below. Blank lines and docstrings are passed over.
 */
export function linesUnder(lines, n, count = 14) {
  const out = []; let closing = null;
  for (let k = n + 1; k <= lines.length && out.length < count; k++) {
    const t = lines[k - 1].trim();
    if (closing) { if (t.includes(closing)) closing = null; continue; }
    const opens = /^[rbu]?("""|''')/.exec(t);
    if (opens) { if (!t.slice(opens[0].length).includes(opens[1])) closing = opens[1]; continue; }
    if (t) out.push([k, lines[k - 1]]);
  }
  return out;
}

export function makeEvidence({ ref, result, walk, order, objects, identifier, head, fetchImpl = fetch, signal }) {
  const newIndex = new Map(order.map((old, n) => [old, n]));
  const everyone = identifier.everyone();
  const scrub = makeScrubber(
    everyone.map((p, old) => ({ ...p, label: newIndex.has(old) ? result.people[newIndex.get(old)].label : '[person]' })),
    { keep: [ref.owner, ref.repo] });

  const { authors, touched: fewTouched } = fileIndex(result);
  // Everyone else who has changed each file, from the history itself: the scan keeps only three of them per file.
  const touched = result.files.map((f, i) => {
    const record = walk?.files?.get(f.p);
    if (!record) return fewTouched[i];
    const own = new Set(authors[i].map(a => a.p));
    return [...record.changes].map(([old, dl]) => ({ p: newIndex.get(old), dl }))
      .filter(x => x.p !== undefined && !own.has(x.p)).sort((a, b) => b.dl - a.dl || a.p - b.p);
  });
  const indexOf = new Map(result.files.map((f, i) => [f.p, i]));
  const importers = result.files.map(() => []);
  const imports = result.files.map(() => []);
  for (const [a, b] of result.deps || []) { imports[a].push(b); importers[b].push(a); }

  const person = i => result.people[i];
  const labelToIndex = new Map(result.people.map((p, i) => [p.label, i]));
  const pathOf = i => result.files[i].p;

  // A path can name a person too ("people/ada-lovelace/notes.py"), so the model and Sentry get it with the names taken
  // out, and what the model says is turned back here. The real path stays for the reader's own links.
  const aliases = new Map(); const originals = new Map();
  for (const { p } of result.files) {
    let alias = scrub.path(p);
    if (alias === p) continue;
    // Two files must not end up with one name.
    const dot = alias.lastIndexOf('.') > alias.lastIndexOf('/') + 1 ? alias.lastIndexOf('.') : alias.length;
    const [stem, ext] = [alias.slice(0, dot), alias.slice(dot)];
    for (let n = 2; indexOf.has(alias) || originals.has(alias); n++) alias = `${stem}~${n}${ext}`;
    aliases.set(p, alias); originals.set(alias, p);
  }
  /** A file's path as the model is told it. */
  const shown = p => aliases.get(p) ?? p;
  /** The model's name for a file -> the path in the repository (or what it said, if that is no file). */
  const real = said => { const p = String(said ?? '').replace(/^\.?\//, ''); return originals.get(p) ?? p; };
  const shownOf = i => shown(pathOf(i));

  // Commits per file, newest first.
  const byPath = new Map();
  const commits = new Map(); // short sha -> { sha, subject, paths:Set }
  for (const entry of [...walk.log].sort((a, b) => b.ts - a.ts)) {
    for (const [path] of entry.changes) {
      if (!indexOf.has(path)) continue;
      if (!byPath.has(path)) byPath.set(path, []);
      byPath.get(path).push(entry);
    }
  }
  const subjectOf = sha => {
    const raw = objects.get(sha)?.data?.toString('utf8') || '';
    const cut = raw.indexOf('\n\n');
    return scrub((cut < 0 ? '' : raw.slice(cut + 2)).split('\n')[0], { subject: true }).slice(0, 140).trim();
  };

  const need = path => {
    const i = indexOf.get(real(path));
    if (i === undefined) throw new ToolError('no_such_file', `There is no file "${String(path).slice(0, 120)}" in this repository at this commit (or it is left out as generated or vendored).`);
    return i;
  };

  const texts = new Map();
  /** The file as the agent may see it: people removed. */
  async function text(path) {
    const i = need(path);
    const p = pathOf(i);
    if (PEOPLE_FILES.test(p)) throw new ToolError('people_file', 'That file is a list of people, which the agent does not read.');
    if (texts.has(p)) return texts.get(p);
    const url = `${RAW}/${ref.owner}/${ref.repo}/${head}/${p.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetchImpl(url, { signal, redirect: 'error' });
    if (!res.ok) throw new ToolError('fetch_failed', `GitHub answered ${res.status} for that file.`);
    // Read piece by piece and stop at the limit: a data file of 100 MB must not be held in memory to be refused.
    const parts = []; let size = 0;
    for await (const part of res.body || []) {
      size += part.length;
      if (size > MAX_FILE) throw new ToolError('too_large', 'That file is too large to read.'); // leaving the loop ends the download
      parts.push(part);
    }
    const buf = Buffer.concat(parts);
    if (buf.includes(0)) throw new ToolError('binary', 'That file is not text.');
    const clean = scrub(buf.toString('utf8')).replace(/\r\n?/g, '\n');
    texts.set(p, clean);
    return clean;
  }

  /** A fresh record of what one run has been shown. */
  const newSeen = () => ({ files: new Map(), commits: new Map(), authorship: new Set() });
  const sawAuthorship = (seen, path, i) => seen.authorship.add(`${path}\0${person(i).label}`);

  const soleOf = who => result.files.map((_, i) => i).filter(i => authors[i].length === 1 && authors[i][0].p === who)
    .sort((a, b) => importers[b].length - importers[a].length || importanceOf(result.files[b]) - importanceOf(result.files[a]) || a - b);

  const about = i => {
    const f = result.files[i];
    return { path: shown(f.p), kind: f.k, changes: f.t, changes_last_year: f.r, imported_by: importers[i].length };
  };

  const tools = {
    list_sole_files(seen, who, { offset = 0 } = {}) {
      const all = soleOf(who);
      const page = all.slice(Math.max(0, offset | 0), Math.max(0, offset | 0) + 15);
      for (const i of page) sawAuthorship(seen, pathOf(i), who);
      return { only_author: person(who).label, total: all.length, shown: page.length, files: page.map(about) };
    },
    // Read for the model before its first turn: the explanations and the repairs in the files only the leaver wrote.
    async caveats(seen, who) {
      const sole = soleOf(who).slice(0, 8);
      // Fetched together: one at a time, this tool was up to a quarter of a run.
      const bodies = await Promise.allSettled(sole.map(i => text(pathOf(i))));
      const notes = [];
      for (let k = 0; k < sole.length; k++) {
        if (notes.length >= NOTES) break;
        const p = pathOf(sole[k]);
        if (bodies[k].status === 'rejected') { if (bodies[k].reason instanceof ToolError) continue; throw bodies[k].reason; }
        const lines = bodies[k].value.split('\n');
        let here = 0; let done = 0; // the last line already handed over
        for (let n = 1; n <= lines.length && here < 4 && notes.length < NOTES; n++) {
          if (!isReason(lines[n - 1])) continue;
          if (!seen.files.has(p)) seen.files.set(p, new Set());
          // From where its sentence begins ("It is no longer true that …") to two lines after it, so that a comment running
          // over lines can be read and quoted whole. A line is cut only where read_file and the check cut it too: a shorter
          // cut here had the agent quote half a sentence joined to the next line, which is in no file.
          const from = Math.max(done + 1, commentStart(lines, n, p));
          const block = lines.slice(from - 1, n + 2).map(l => l.trim().slice(0, LINE_CHARS));
          block.forEach((_, k) => seen.files.get(p).add(from + k));
          notes.push({ path: shown(p), line: from, text: block.join('\n') });
          here++; n += 2; done = n;
        }
      }
      const repairs = new Map();
      for (const i of soleOf(who)) {
        const p = pathOf(i);
        for (const e of byPath.get(p) || []) {
          const sha = e.sha.slice(0, 7);
          if (repairs.has(sha)) continue;
          const subject = subjectOf(e.sha);
          if (PUT_RIGHT.test(subject)) repairs.set(sha, { ts: e.ts, sha, full: e.sha, date: isoDay(e.ts), path: p, subject });
        }
      }
      const fix_commits = [...repairs.values()].sort((a, b) => b.ts - a.ts).slice(0, 8).map(({ full, ts, ...r }) => {
        seen.commits.set(r.sha, { sha: full, subject: r.subject, paths: new Set([r.path]) });
        return { ...r, path: shown(r.path) };
      });
      return { comments_that_explain_or_warn: notes, commits_that_put_something_right: fix_commits };
    },
    // Active people who have changed the files only the leaver wrote: the only ones who could plausibly take over.
    successor_candidates(seen, who) {
      const sole = soleOf(who);
      const theirs = new Map(); // person -> [{ i, changes }]
      for (const i of sole) {
        for (const t of touched[i]) {
          if (t.p === who || person(t.p).inactive) continue;
          if (!theirs.has(t.p)) theirs.set(t.p, []);
          theirs.get(t.p).push({ i, changes: t.dl });
        }
      }
      const total = list => list.reduce((n, x) => n + x.changes, 0);
      // One sweeping commit touches many files and teaches none of them: people with fewer than three commits in the whole
      // repository come after everyone else.
      const passing = p => (person(p).commits < 3 ? 1 : 0);
      const ranked = [...theirs].sort(([a, x], [b, y]) => passing(a) - passing(b) || y.length - x.length || total(y) - total(x) || a - b).slice(0, 4);
      const candidates = ranked.map(([p, list]) => {
        const files = list.sort((a, b) => b.changes - a.changes).slice(0, 5).map(({ i, changes }) => {
          sawAuthorship(seen, pathOf(i), p);
          return { path: shownOf(i), changes };
        });
        return { contributor: person(p).label, changed_this_many_of_those_files: list.length, commits_in_the_repository: person(p).commits, last_commit: person(p).last, files };
      });
      return { files_only_they_wrote: sole.length, candidates, note: candidates.length ? undefined : 'No active contributor has changed any of those files.' };
    },
    async read_file(seen, who, { path, start_line = 1, end_line } = {}) {
      const body = await text(path);
      const p = pathOf(need(path));
      const lines = body.split('\n');
      const from = Math.max(1, Math.min(lines.length, start_line | 0 || 1));
      const to = Math.min(lines.length, from + MAX_LINES - 1, Math.max(from + MIN_LINES - 1, end_line | 0 || from + MAX_LINES - 1));
      let out = ''; let last = from - 1;
      for (let n = from; n <= to; n++) {
        const line = `${n}| ${lines[n - 1].slice(0, LINE_CHARS)}\n`;
        if (out.length + line.length > MAX_CHARS) break;
        out += line; last = n;
      }
      if (!seen.files.has(p)) seen.files.set(p, new Set());
      for (let n = from; n <= last; n++) seen.files.get(p).add(n);
      return { path: shown(p), lines: `${from}-${last} of ${lines.length}`, content: out };
    },
    async outline(seen, who, { path } = {}) {
      const body = await text(path);
      const p = pathOf(need(path));
      const lines = body.split('\n');
      const rows = [];
      for (let n = 1; n <= lines.length; n++) {
        const line = lines[n - 1];
        const caution = isCaution(line);
        if (!caution && !isDefinition(p, line)) continue;
        rows.push({ n, caution, row: `${n}| ${line.slice(0, 120)}\n` });
      }
      const found = rows.length;
      // Where the extra patterns find many methods, the comments that warn are kept first, so they are not crowded out.
      const first = BY_TYPE.some(([type]) => type.test(p)) ? [...rows].sort((a, b) => b.caution - a.caution || a.n - b.n) : rows;
      const kept = []; let size = 0;
      for (const r of first) {
        if (size + r.row.length > MAX_CHARS) continue;
        size += r.row.length;
        kept.push(r);
      }
      const out = kept.sort((a, b) => a.n - b.n).map(r => r.row).join('');
      if (kept.length) {
        if (!seen.files.has(p)) seen.files.set(p, new Set());
        for (const r of kept) seen.files.get(p).add(r.n);
      }
      return { path: shown(p), total_lines: lines.length, matching_lines: found, content: out || '(no definitions or notes recognised: use read_file)' };
    },
    file_history(seen, who, { path } = {}) {
      const p = pathOf(need(path));
      const list = byPath.get(p) || [];
      const newest = list.slice(0, 10).map(e => {
        const sha = e.sha.slice(0, 7);
        const subject = subjectOf(e.sha);
        seen.commits.set(sha, { sha: e.sha, subject, paths: (seen.commits.get(sha)?.paths || new Set()).add(p) });
        const who7 = newIndex.get(e.who);
        return { sha, date: isoDay(e.ts), by: who7 === undefined ? 'a bot' : person(who7).label, subject };
      });
      return { path: shown(p), commits_in_total: list.length, newest };
    },
    file_links(seen, who, { path } = {}) {
      const i = need(path);
      return {
        path: shownOf(i), imports: imports[i].slice(0, 12).map(shownOf), imported_by_count: importers[i].length, imported_by: importers[i].slice(0, 12).map(shownOf),
        note: result.depsInfo ? undefined : 'Imports were not read for this repository.',
      };
    },
    who_knows(seen, who, { path } = {}) {
      const i = need(path);
      const p = pathOf(i);
      const row = (x, author) => {
        sawAuthorship(seen, p, x.p);
        return { contributor: person(x.p).label, author, changes: x.dl, ...(author ? { doa: x.doa } : {}), last_commit: person(x.p).last, inactive: person(x.p).inactive };
      };
      return { path: shown(p), people: [...authors[i].map(a => row(a, true)), ...touched[i].map(t => row(t, false))] };
    },
  };

  /** For a rejected claim: the code under its quote, which then counts as shown to the agent. */
  async function under(seen, path, line) {
    const found = linesUnder((await text(path)).split('\n'), line);
    if (!found.length) return '';
    const p = pathOf(need(path));
    if (!seen.files.has(p)) seen.files.set(p, new Set());
    for (const [n] of found) seen.files.get(p).add(n);
    return found.map(([n, t]) => `${n}| ${t.slice(0, LINE_CHARS)}`).join('\n');
  }

  /** The files only `who` is an author of that `other` has changed, most changes first: [{ i, changes }]. */
  const changedBy = (who, other) => soleOf(who).map(i => ({ i, changes: touched[i].find(t => t.p === other)?.dl || 0 })).filter(x => x.changes).sort((a, b) => b.changes - a.changes);
  /** Someone as the successor, in the program's own words and on its own evidence; null if they have changed none of the files. */
  function takeoverRecord(who, other) {
    const files = changedBy(who, other);
    if (!files.length || other === who || person(other).inactive) return null;
    const { label, last } = person(other);
    const all = soleOf(who).length;
    return {
      contributor: label, by: 'program',
      reason: `${label} has changed ${files.length} of the ${all} ${all === 1 ? 'file' : 'files'} where ${person(who).label} is the main author, most recently active on ${last}.`,
      citations: files.slice(0, 3).map(({ i }) => ({ type: 'authorship', path: pathOf(i), contributor: label })),
    };
  }

  return {
    head, result, scrub, shown, real, text, under, newSeen, tools, soleOf, labelToIndex, person, takeoverRecord,
    // How many of the files only `who` wrote the person called `label` has ever changed. Counted here, not by the model.
    overlap: (who, label) => {
      const p = labelToIndex.get(label);
      const sole = soleOf(who);
      return p === undefined ? null : { files: sole.filter(i => [...authors[i], ...touched[i]].some(x => x.p === p)).length, of: sole.length };
    },
    has: path => indexOf.has(path),
    isAuthorOrToucher: (path, who) => { const i = indexOf.get(path); return i !== undefined && [...authors[i], ...touched[i]].some(x => x.p === who); },
    commitTouches: (sha, path) => (byPath.get(path) || []).some(e => e.sha.startsWith(sha)),
    subjectOf,
    fileCount: result.files.length,
    filesDropped: result.stats.filesDropped, // less active files the scanner left out of a very large repository
  };
}
