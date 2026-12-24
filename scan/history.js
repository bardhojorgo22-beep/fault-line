// Turn commit and tree objects into per-file change counts, the way
// `git log --no-renames --name-status` would report them (checked against real git in scripts/verify-against-git.mjs):
//  - merge commits show no changes of their own;
//  - a root commit adds everything in it;
//  - a rename is a delete plus an add (the new path is a new file, created by whoever moved it).

// "Name <email> 1700000000 +0100" is read from the end. One pattern for the whole line tried every "<" in it against
// everything after it, and whoever made the repository chooses how long that line is.
function parseAuthor(line) {
  const tail = /> (\d+) ([+-]\d{4})$/.exec(line);
  if (!tail) return null;
  const head = line.slice(0, tail.index);
  const open = head.indexOf('<', head.lastIndexOf('>') + 1);
  if (open < 0) return null;
  const name = head.slice(0, open).replace(/ $/, '');
  if (/[\r\u2028\u2029]/.test(name)) return null;
  return { name, email: head.slice(open + 1), ts: +tail[1] };
}

export function parseCommit(buf) {
  const s = buf.toString('utf8');
  const cut = s.indexOf('\n\n');
  const head = cut < 0 ? s : s.slice(0, cut);
  const out = { tree: null, parents: [], name: '', email: '', ts: 0 };
  for (const line of head.split('\n')) {
    if (line.startsWith('tree ')) out.tree = line.slice(5);
    else if (line.startsWith('parent ')) out.parents.push(line.slice(7));
    else if (line.startsWith('author ')) Object.assign(out, parseAuthor(line.slice(7)));
  }
  return out;
}

/** A tree entry's mode the way git itself reads it: old tools wrote "040000" folders and "100664" files. */
export function canonicalMode(mode) {
  const m = parseInt(mode, 8);
  const type = m & 0o170000;
  if (type === 0o100000) return m & 0o100 ? '100755' : '100644';
  return type === 0o040000 ? '40000' : type === 0o120000 ? '120000' : '160000';
}

/** Entries of a tree object: [{ name, sha, dir, file }]. Submodules (160000) and symlinks (120000) are not files. */
export function parseTree(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const sp = buf.indexOf(0x20, i);
    const nul = buf.indexOf(0, sp);
    if (sp < 0 || nul < 0 || nul + 21 > buf.length) throw new Error('bad tree object');
    const mode = canonicalMode(buf.toString('latin1', i, sp));
    const name = buf.toString('utf8', sp + 1, nul);
    const sha = buf.toString('hex', nul + 1, nul + 21);
    out.push({ name, sha, mode, dir: mode === '40000', file: mode === '100644' || mode === '100755' });
    i = nul + 21;
  }
  return out;
}

/**
 * Reads trees by id, parsed once while they are in use. Parsed, a tree takes several times its own size, so only the
 * newest TREE_LIMITS.cached bytes of trees are kept that way (in two halves, the older one dropped when the newer is
 * full); a dropped tree is parsed again when asked for. Keeping every tree of a long history took most of the memory.
 */
export function makeTreeReader(objects) {
  let newer = new Map(); let older = new Map(); let held = 0;
  return sha => {
    let entries = newer.get(sha);
    if (entries !== undefined) return entries;
    const o = objects.get(sha);
    entries = older.get(sha) ?? (o && o.type === 'tree' ? parseTree(o.data) : null);
    if (held > TREE_LIMITS.cached / 2) { older = newer; newer = new Map(); held = 0; }
    newer.set(sha, entries);
    held += o ? o.data.length : 40;
    return entries;
  };
}

// Folders can be shared inside a repository, so a few bytes of them can stand for millions of files, and a few thousand
// small commits for millions of changes. These ceilings are above anything a real repository needs here. Measured on
// angular, django, pandas and react: at most 12,000 files listed, 13 million entries compared, 500,000 changes and
// 374,000 pairs of files. Walking 60 million entries takes about as long as the whole scan may.
export const TREE_LIMITS = { listed: 300_000, walked: 60_000_000, chars: 1e9, path: 4096, changes: 3_000_000, pairs: 2_000_000, cached: 32e6 };

export class TreeTooLarge extends Error {
  constructor(what = 'files and folders') { super(`more ${what} than this reader takes`); this.name = 'TreeTooLarge'; this.code = 'too_large'; this.what = what; }
}
const MORE_HISTORY = 'changes in its history';

/** What one listing, or one whole walk, may still read and report. */
const budgetFor = entries => ({ entries, chars: TREE_LIMITS.chars, changes: TREE_LIMITS.changes });
function spend(budget, entries, prefix) {
  budget.entries -= entries;
  budget.chars -= entries * prefix.length;
  if (budget.entries < 0 || budget.chars < 0 || prefix.length > TREE_LIMITS.path) throw new TreeTooLarge();
}
/** One changed file, within what may be reported: walkHistory keeps every one of them. */
function report(out, budget, change) {
  if (--budget.changes < 0) throw new TreeTooLarge(MORE_HISTORY);
  out.push(change);
}

/** All files under a tree: pushes { path, sha }. */
export function listFiles(readTree, treeSha, prefix = '', out = [], budget = budgetFor(TREE_LIMITS.listed)) {
  const entries = readTree(treeSha);
  if (!entries) return out;
  spend(budget, entries.length, prefix);
  for (const e of entries) {
    if (e.dir) listFiles(readTree, e.sha, `${prefix}${e.name}/`, out, budget);
    else if (e.file) out.push({ path: `${prefix}${e.name}`, sha: e.sha });
  }
  return out;
}

/** Changed regular files between two trees (either may be null): [{ path, status: 'A'|'M'|'D', sha }]. */
export function diffTrees(readTree, a, b, prefix = '', out = [], budget = budgetFor(TREE_LIMITS.listed)) {
  if (a === b) return out;
  const ea = a ? readTree(a) : [];
  const eb = b ? readTree(b) : [];
  if (!ea || !eb) throw new Error('a tree is missing from the history GitHub sent');
  spend(budget, ea.length + eb.length, prefix);
  const ma = new Map(ea.map(e => [e.name, e]));
  const mb = new Map(eb.map(e => [e.name, e]));
  for (const [name, x] of ma) {
    const y = mb.get(name);
    if (x.dir) {
      if (!(y && y.dir)) diffTrees(readTree, x.sha, null, `${prefix}${name}/`, out, budget);
    } else if (x.file && !(y && y.file)) report(out, budget, { path: `${prefix}${name}`, status: 'D', sha: x.sha });
  }
  for (const [name, y] of mb) {
    const x = ma.get(name);
    if (y.dir) diffTrees(readTree, x && x.dir ? x.sha : null, y.sha, `${prefix}${name}/`, out, budget);
    else if (y.file) {
      if (x && x.file) {
        // Same contents and mode: unchanged. (A mode-only change is a change, as git log reports it.)
        if (x.sha !== y.sha || x.mode !== y.mode) report(out, budget, { path: `${prefix}${name}`, status: 'M', sha: y.sha });
      } else report(out, budget, { path: `${prefix}${name}`, status: 'A', sha: y.sha });
    }
  }
  return out;
}

/** Parents before children (oldest first). */
export function orderCommits(commits, head) {
  const order = [];
  const state = new Map(); // 1 = on the stack, 2 = emitted
  const stack = [[head, 0]];
  state.set(head, 1);
  while (stack.length) {
    const top = stack[stack.length - 1];
    const c = commits.get(top[0]);
    if (c && top[1] < c.parents.length) {
      const p = c.parents[top[1]++];
      if (!state.has(p)) { state.set(p, 1); stack.push([p, 0]); }
      continue;
    }
    stack.pop();
    if (c && state.get(top[0]) !== 2) { state.set(top[0], 2); order.push(top[0]); }
  }
  return order;
}

const fresh = () => ({ creator: -1, changes: new Map(), total: 0, recent: 0, last: 0, gone: false });

/** [earliest, latest] commit time, in seconds, that can be true: after 1980 and no later than two days from now. */
export const credibleDates = () => [Date.UTC(1980, 0, 1) / 1000, Date.now() / 1000 + 2 * 86400];

/**
 * Walk the whole history. Throws TreeTooLarge past what TREE_LIMITS allows.
 *  identify(name, email) -> person index, or -1 for bots (whose changes are not counted).
 *  keepPath(path) -> bool.
 * Returns { files: Map<path, {creator, changes: Map<person, n>, total, recent, last}>, pairs: Map<"a\0b", n>,
 *           stats, commits, readTree, first, last, people: Map<person, {commits, first, last}> }.
 */
export function walkHistory({ objects, head, identify, keepPath, pairMax = 30, recentDays = 365 }) {
  const commits = new Map();
  for (const [sha, o] of objects) if (o.type === 'commit') commits.set(sha, parseCommit(o.data));
  const readTree = makeTreeReader(objects);
  const order = orderCommits(commits, head);
  let first = Infinity; let last = 0;
  // Some histories hold a commit dated 1970, or years ahead: a broken clock, not the project's start or its latest day.
  // Every "last year" and "inactive for a year" is counted back from `last`.
  const [earliest, latest] = credibleDates();
  for (const sha of order) { const { ts } = commits.get(sha); if (ts >= earliest && ts < first) first = ts; if (ts > last && ts <= latest) last = ts; }
  const recentFrom = last - recentDays * 86400;
  const files = new Map();
  const pairs = new Map();
  const people = new Map();
  const stats = { commits: order.length, merges: 0, bots: 0, counted: 0 };
  const log = []; // per non-merge commit: when, who, which kept files; for the year-by-year view
  const budget = budgetFor(TREE_LIMITS.walked); // for the whole history together

  // Learn every identity before counting, so that who-is-who does not depend on commit order.
  if (identify.register) for (const sha of order) { const c = commits.get(sha); identify.register(c.name, c.email); }

  for (const sha of order) {
    const c = commits.get(sha);
    if (c.parents.length > 1) { stats.merges++; continue; }
    const parent = c.parents[0];
    if (parent !== undefined && !commits.has(parent)) throw new Error('history is incomplete (a parent commit is missing)');
    const changes = diffTrees(readTree, parent === undefined ? null : commits.get(parent).tree, c.tree, '', [], budget);
    const who = identify(c.name, c.email);
    if (who < 0) stats.bots++;
    else {
      stats.counted++;
      let p = people.get(who);
      if (!p) people.set(who, p = { commits: 0, first: c.ts, last: c.ts });
      p.commits++;
      if (c.ts < p.first) p.first = c.ts;
      if (c.ts > p.last) p.last = c.ts;
    }
    const touched = [];
    const entry = { sha, ts: c.ts, who, changes: [] };
    log.push(entry);
    for (const ch of changes) {
      if (!keepPath(ch.path)) continue;
      entry.changes.push([ch.path, ch.status]);
      let f = files.get(ch.path);
      if (ch.status === 'D') { if (f) f.gone = true; continue; }
      if (!f) files.set(ch.path, f = fresh());
      // Added again after being deleted: a new file. (Two branches adding the same path keep the first creator.)
      if (ch.status === 'A' && (f.gone || (f.total === 0 && f.creator < 0))) {
        if (f.gone) files.set(ch.path, f = fresh());
        f.creator = who;
      }
      f.gone = false;
      if (who < 0) continue;
      f.changes.set(who, (f.changes.get(who) || 0) + 1);
      f.total++;
      if (c.ts >= recentFrom) f.recent++;
      if (c.ts > f.last) f.last = c.ts;
      touched.push(ch.path);
    }
    if (touched.length > 1 && touched.length <= pairMax) {
      touched.sort();
      for (let i = 0; i < touched.length; i++) for (let j = i + 1; j < touched.length; j++) {
        const k = `${touched[i]}\0${touched[j]}`;
        const n = pairs.get(k);
        if (n === undefined && pairs.size >= TREE_LIMITS.pairs) throw new TreeTooLarge(MORE_HISTORY);
        pairs.set(k, (n || 0) + 1);
      }
    }
  }
  return { files, pairs, stats, log, commits, order, readTree, people, first: first === Infinity ? 0 : first, last };
}
