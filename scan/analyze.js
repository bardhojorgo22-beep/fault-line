// Repository scan: a public GitHub repo's full history -> a compact, anonymised result the browser turns into an
// engine graph. The result holds no emails; contributor names are included only when the caller passes names:true
// (the website's "show names" switch), and never in the saved example files.
import { lsRefs, fetchHistory, fetchBlobs, ScanError } from './gitclient.js';
import { walkHistory, listFiles, makeTreeReader, parseCommit, TreeTooLarge } from './history.js';
import { classifyPath, isGeneratedContent, looksLikeEmail } from './classify.js';
import { parseMailmap, makeIdentifier } from './identity.js';
import { fileAuthorship } from './doa.js';
import { resolveDeps, IMPORT_LANGS, decodeSource } from './imports.js';
import { timeline } from './timeline.js';

export const SCAN_VERSION = 2;
export const INACTIVE_DAYS = 365; // no commit for a year (counted back from the newest commit) = "inactive"
// .mailmap, package.json and go.mod are read whole: a real one is a few kilobytes, a made-up one can be gigabytes once parsed.
const MAX_EXTRA = 1e6;
const MAX_EXTRAS = 400; // how many of them: a large monorepo has a few hundred package.json files
const GONE_LISTED = 3; // inactive non-authors listed per file
const DAY = 86400;
const isoDay = ts => new Date(ts * 1000).toISOString().slice(0, 10);
const r3 = x => Math.round(x * 1000) / 1000;

/**
 * Pure: walked history -> scan result.
 *  exclude: paths to leave out (files whose contents say they are generated).
 */
export function summarise(walk, identifier, { head, repo, branch = null, names = false, exclude = new Set(), maxFiles = 6000, contents = null, extras = null, inspect = null } = {}) {
  const headCommit = walk.commits.get(head);
  if (!headCommit) throw new ScanError('github', 'HEAD commit missing from the history GitHub sent');
  const headFiles = listFiles(walk.readTree, headCommit.tree);
  const classes = new Map();
  for (const f of headFiles) { const c = classifyPath(f.path); if (c && !exclude.has(f.path) && !looksLikeEmail(f.path)) classes.set(f.path, c); }

  const asOf = walk.last || Math.floor(Date.now() / 1000);
  const rows = [];
  let noHistory = 0;
  for (const [path] of classes) {
    const f = walk.files.get(path);
    if (!f || f.gone || !f.total) { noHistory++; continue; }
    rows.push({ path, f });
  }
  // Too many files: keep the ones changed most (recent changes count three times).
  const weight = r => r.f.recent * 3 + r.f.total;
  rows.sort((a, b) => weight(b) - weight(a) || (a.path < b.path ? -1 : 1));
  const dropped = Math.max(0, rows.length - maxFiles);
  const kept = rows.slice(0, maxFiles).sort((a, b) => (a.path < b.path ? -1 : 1));
  const fileIdx = new Map(kept.map((r, i) => [r.path, i]));

  // Authorship per file.
  const perFile = kept.map(r => fileAuthorship(r.f.changes, r.f.creator));
  const touchedBy = new Map(); // person -> files they changed
  const authoredBy = new Map(); // person -> files they author
  for (const rowsOf of perFile) for (const x of rowsOf) {
    touchedBy.set(x.person, (touchedBy.get(x.person) || 0) + 1);
    if (x.author) authoredBy.set(x.person, (authoredBy.get(x.person) || 0) + 1);
  }
  // People appear if they changed a file that is shown, numbered by files authored, then commits.
  const commitsOf = p => walk.people.get(p)?.commits || 0;
  const order = [...touchedBy.keys()].sort((a, b) => (authoredBy.get(b) || 0) - (authoredBy.get(a) || 0) || commitsOf(b) - commitsOf(a) || a - b);
  const newIdx = new Map(order.map((old, n) => [old, n]));
  inspect?.({ walk, order }); // server-side use only: the handover agent reads commit history from here
  const people = order.map((old, n) => {
    const s = walk.people.get(old);
    const o = {
      id: `c${n + 1}`, label: `Contributor ${n + 1}`, commits: commitsOf(old), authored: authoredBy.get(old) || 0, touched: touchedBy.get(old) || 0,
      first: s ? isoDay(s.first) : null, last: s ? isoDay(s.last) : null, inactive: s ? (asOf - s.last) / DAY > INACTIVE_DAYS : false,
    };
    const name = names ? identifier.nameOf(old) : null;
    if (name) o.name = name;
    return o;
  });

  const authors = []; // [file, person, doa, changes]
  // [file, person, changes]: changed it without being an author. Everyone still active is listed, because each of them
  // could take it over. Those who have left cannot, so only a few are kept (to be shown) and the rest are counted.
  const others = [];
  const gone = old => { const s = walk.people.get(old); return s ? (asOf - s.last) / DAY > INACTIVE_DAYS : false; };
  const files = kept.map((r, i) => {
    let listed = 0; let unlisted = 0;
    for (const x of perFile[i]) {
      if (x.author) authors.push([i, newIdx.get(x.person), r3(x.doa), x.dl]);
      else if (!gone(x.person)) others.push([i, newIdx.get(x.person), x.dl]);
      else if (listed < GONE_LISTED) { others.push([i, newIdx.get(x.person), x.dl]); listed++; }
      else unlisted++;
    }
    const c = classes.get(r.path);
    return {
      p: r.path, k: c.kind, ...(c.lang ? { l: c.lang } : {}), t: r.f.total, r: r.f.recent,
      d: Math.max(0, Math.round((asOf - r.f.last) / DAY)), c: r.f.creator >= 0 && newIdx.has(r.f.creator) ? newIdx.get(r.f.creator) : -1,
      ...(unlisted ? { u: unlisted } : {}),
    };
  });

  // Files that change together (co-change): used to suggest who could take a file over, never to claim a dependency.
  const co = [];
  for (const [k, n] of walk.pairs) {
    if (n < 3) continue;
    const [pa, pb] = k.split('\0');
    const a = fileIdx.get(pa); const b = fileIdx.get(pb);
    if (a === undefined || b === undefined) continue;
    const j = n / (files[a].t + files[b].t - n);
    if (j >= 0.2) co.push([a, b, n, j]);
  }
  co.sort((x, y) => y[3] - x[3] || y[2] - x[2] || x[0] - y[0] || x[1] - y[1]);
  const degree = new Map();
  const coKept = [];
  for (const [a, b, n] of co) {
    if ((degree.get(a) || 0) >= 6 || (degree.get(b) || 0) >= 6) continue;
    degree.set(a, (degree.get(a) || 0) + 1); degree.set(b, (degree.get(b) || 0) + 1);
    coKept.push([a, b, n]);
  }

  // The main line (first parents) says exactly which files existed at the end of each year.
  const line = [];
  for (let c = headCommit; c; c = walk.commits.get(c.parents[0])) line.push(c);
  const existing = (year, isLast) => {
    if (isLast) return kept.map(r => r.path); // the same files as today's numbers
    const end = Date.UTC(year + 1, 0, 1) / 1000;
    const at = line.find(c => c.ts < end);
    return at ? listFiles(walk.readTree, at.tree).map(f => f.path).filter(p => classifyPath(p) && !exclude.has(p) && !looksLikeEmail(p)) : null;
  };

  let deps = []; let depsInfo = null;
  if (contents) {
    const res = resolveDeps(files, contents, extras || new Map());
    deps = res.deps; depsInfo = res.info;
  }

  return {
    v: SCAN_VERSION,
    repo: { owner: repo?.owner ?? null, name: repo?.repo ?? null, branch, head: head.slice(0, 7) },
    window: {
      commits: walk.stats.commits, counted: walk.stats.counted, merges: walk.stats.merges, bots: walk.stats.bots,
      since: walk.first ? isoDay(walk.first) : null, until: walk.last ? isoDay(walk.last) : null, asOf: isoDay(asOf),
    },
    stats: {
      filesAtHead: headFiles.length, filesShown: files.length, filesDropped: dropped, filesNoHistory: noHistory,
      filesIgnored: headFiles.length - classes.size, filesGenerated: exclude.size, people: people.length, aliasesMerged: identifier.mergedAliases(),
    },
    people, files, authors, others, co: coKept, deps, depsInfo,
    years: timeline(walk.log, { existing }),
  };
}

/** Pure convenience: history objects -> result (used by tests and the examples builder). */
export function analyzeHistory({ objects, head, repo, branch, names = false, mailmap = '', exclude, maxFiles, contents, extras }) {
  const identifier = makeIdentifier(parseMailmap(mailmap));
  const walk = walkHistory({ objects, head, identify: identifier.identify, keepPath: p => classifyPath(p) !== null });
  return summarise(walk, identifier, { head, repo, branch, names, exclude, maxFiles, contents, extras });
}

const utf8 = decodeSource;

/** Runs one part of the reading, and says in the visitor's words that the repository is past what it takes. */
function withinLimits(read) {
  try { return read(); } catch (e) {
    if (!(e instanceof TreeTooLarge)) throw e;
    throw new ScanError('too_large', `This repository has more ${e.what} than the live scan reads. Try a smaller one, or an example.`);
  }
}

/**
 * Network: scan one public repository.
 *  onProgress({ stage, message }) reports what is really happening.
 *  imports: also read source file contents (only those files) to find which files import which.
 *  at: scan as of this commit id instead of the newest (used to reproduce published measurements).
 *  auth: a signed-in visitor's token, for a private repository. It is only passed to the git client.
 */
export async function analyzeRepo(ref, { at = null, names = false, imports = true, maxFiles = 6000, onProgress = () => {}, fetchImpl, signal, maxBytes = 60e6, maxSources = 2500, sourceBytes = 8e6, auth = null, inspect = null } = {}) {
  const net = { fetchImpl, signal, auth };
  const started = Date.now();
  onProgress({ stage: 'refs', message: 'Asking GitHub for the default branch' });
  const { head, branch } = at ? { head: at, branch: null } : await lsRefs(ref, net);
  onProgress({ stage: 'download', message: 'Downloading the full history (commits and folder listings, no file contents)' });
  let h;
  try { h = await fetchHistory(ref, head, { maxBytes, ...net }); } catch (e) {
    if (e.code === 'too_large' && !e.unpacked) throw new ScanError('too_large', `This repository's history is larger than the live scan allows (${Math.round(maxBytes / 1e6)} MB). Try one of the examples, or a smaller repository.`);
    throw e;
  }
  onProgress({ stage: 'analyse', message: `Reading ${h.objectCount.toLocaleString('en')} git objects (${(h.packBytes / 1e6).toFixed(1)} MB)` });

  // HEAD's files, so that .mailmap, package.json and go.mod can be fetched.
  const headCommit = h.objects.get(head);
  if (!headCommit) throw new ScanError('github', 'HEAD commit missing from the history GitHub sent');
  const headFiles = withinLimits(() => listFiles(makeTreeReader(h.objects), parseCommit(headCommit.data).tree));
  const shaOf = new Map(headFiles.map(f => [f.path, f.sha]));
  // Those nearest the root first: past the cap, it is the project's own go.mod and package.json that matter.
  const extraPaths = headFiles.map(f => f.path).filter(p => p === '.mailmap' || (/(^|\/)(package\.json|go\.mod)$/.test(p) && classifyPath(p)))
    .sort((a, b) => a.split('/').length - b.split('/').length).slice(0, MAX_EXTRAS);
  const extras = new Map();
  let mailmap = '';
  if (extraPaths.length) {
    const { blobs } = await fetchBlobs(ref, [...new Set(extraPaths.map(p => shaOf.get(p)))], { maxBytes: 2e6, maxUnpacked: 20e6, ...net });
    for (const p of extraPaths) { const b = blobs.get(shaOf.get(p)); if (b && b.length <= MAX_EXTRA) extras.set(p, utf8(b)); }
    mailmap = extras.get('.mailmap') || '';
  }

  const identifier = makeIdentifier(parseMailmap(mailmap));
  onProgress({ stage: 'history', message: 'Replaying every commit' });
  const walk = withinLimits(() => walkHistory({ objects: h.objects, head, identify: identifier.identify, keepPath: p => classifyPath(p) !== null }));
  if (!walk.stats.counted) throw new ScanError('empty', 'No commits by people were found (only bots or merges).');

  // Source contents, to read imports and spot generated files. Busiest files first, within a byte budget.
  let contents = null;
  let exclude = new Set();
  let sourcesTruncated = false;
  if (imports) {
    const candidates = [...shaOf.keys()].filter(p => { const c = classifyPath(p); return c && (c.kind === 'code' || c.kind === 'test') && c.lang && IMPORT_LANGS.has(c.lang) && walk.files.get(p)?.total; })
      .sort((a, b) => { const x = walk.files.get(a); const y = walk.files.get(b); return (y.recent * 3 + y.total) - (x.recent * 3 + x.total) || (a < b ? -1 : 1); })
      .slice(0, maxSources);
    contents = new Map();
    let used = 0;
    for (let i = 0; i < candidates.length && used < sourceBytes && Date.now() - started < 35000; i += 400) {
      const batch = candidates.slice(i, i + 400);
      onProgress({ stage: 'imports', message: `Reading imports in source files (${Math.min(i + 400, candidates.length)} of ${candidates.length})` });
      // Imports are an extra: if GitHub is slow or the time is up, finish without the rest instead of failing.
      let got;
      try { got = await fetchBlobs(ref, [...new Set(batch.map(p => shaOf.get(p)))], { maxBytes: sourceBytes - used, ...net }); } catch (e) {
        if (!['timeout', 'network', 'rate_limited'].includes(e.code)) throw e;
        sourcesTruncated = true; break;
      }
      const { blobs, truncated } = got;
      for (const p of batch) {
        const b = blobs.get(shaOf.get(p));
        if (!b || b.length > 400000) continue;
        const s = utf8(b);
        used += Math.ceil(b.length / 4); // roughly the compressed size
        if (isGeneratedContent(s)) exclude.add(p); else contents.set(p, s);
      }
      if (truncated) { sourcesTruncated = true; break; }
    }
    if (contents.size + exclude.size < candidates.length) sourcesTruncated = true;
  }
  onProgress({ stage: 'graph', message: 'Working out who holds what' });
  const result = withinLimits(() => summarise(walk, identifier, {
    head, repo: ref, branch, names, exclude, maxFiles, contents, extras,
    inspect: inspect && (seen => inspect({ ...seen, objects: h.objects, identifier, head, contents })),
  }));
  result.fetch = { packBytes: h.packBytes, objects: h.objectCount, ms: Date.now() - started, sourcesRead: contents?.size ?? 0, sourcesTruncated };
  return result;
}
