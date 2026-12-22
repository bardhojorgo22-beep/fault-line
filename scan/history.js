// Turn commit and tree objects into "who changed which file, when" events.
// A commit is attributed to its author. Merge commits are skipped (the commits they merge are in the window and are
// counted themselves). A commit whose parent is outside the window (the oldest commit of a depth-limited history) has
// nothing to diff against and is skipped, never credited with the whole tree. Commits touching more than `bulkLimit`
// files (mass reformat, vendoring, renames of whole folders) are not attributed, because they say nothing about who
// knows a file. Exact renames (same file contents under a new path) carry the old file's history with them.

export function parseCommit(buf) {
  const s = buf.toString('utf8');
  const cut = s.indexOf('\n\n');
  const head = cut < 0 ? s : s.slice(0, cut);
  const out = { tree: null, parents: [], name: '', email: '', ts: 0 };
  for (const line of head.split('\n')) {
    if (line.startsWith('tree ')) out.tree = line.slice(5);
    else if (line.startsWith('parent ')) out.parents.push(line.slice(7));
    else if (line.startsWith('author ')) {
      const m = line.slice(7).match(/^(.*?) <([^>]*)> (\d+) ([+-]\d{4})$/);
      if (m) { out.name = m[1]; out.email = m[2]; out.ts = +m[3]; }
    }
  }
  return out;
}

/** Entries of a tree object: [{ name, sha, dir, file }]. Submodules (160000) and symlinks (120000) are not files. */
export function parseTree(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const sp = buf.indexOf(0x20, i);
    const nul = buf.indexOf(0, sp);
    if (sp < 0 || nul < 0 || nul + 21 > buf.length) throw new Error('bad tree object');
    const mode = buf.toString('latin1', i, sp);
    const name = buf.toString('utf8', sp + 1, nul);
    const sha = buf.toString('hex', nul + 1, nul + 21);
    out.push({ name, sha, dir: mode === '40000', file: mode === '100644' || mode === '100755' });
    i = nul + 21;
  }
  return out;
}

export function makeTreeReader(objects) {
  const cache = new Map();
  return sha => {
    if (cache.has(sha)) return cache.get(sha);
    const o = objects.get(sha);
    const entries = o && o.type === 'tree' ? parseTree(o.data) : null;
    cache.set(sha, entries);
    return entries;
  };
}

/** All files under a tree: pushes { path, sha } (used for HEAD's file list and for added/removed folders). */
export function listFiles(readTree, treeSha, prefix, out) {
  const entries = readTree(treeSha);
  if (!entries) return out;
  for (const e of entries) {
    if (e.dir) listFiles(readTree, e.sha, `${prefix}${e.name}/`, out);
    else if (e.file) out.push({ path: `${prefix}${e.name}`, sha: e.sha });
  }
  return out;
}

/** Changed files between two trees (either may be null): [{ path, status: 'A'|'M'|'D', sha }]. */
export function diffTrees(readTree, a, b, prefix = '', out = []) {
  if (a === b) return out;
  const ea = a ? readTree(a) : [];
  const eb = b ? readTree(b) : [];
  if (a && !ea) return out; // a tree we were not sent (should not happen): skip rather than invent changes
  if (b && !eb) return out;
  const ma = new Map(ea.map(e => [e.name, e]));
  const mb = new Map(eb.map(e => [e.name, e]));
  for (const [name, x] of ma) {
    const y = mb.get(name);
    if (y && x.sha === y.sha && x.dir === y.dir && x.file === y.file) continue;
    if (x.dir) {
      diffTrees(readTree, x.sha, y && y.dir ? y.sha : null, `${prefix}${name}/`, out);
    } else if (x.file && !(y && y.file)) out.push({ path: `${prefix}${name}`, status: 'D', sha: x.sha });
  }
  for (const [name, y] of mb) {
    const x = ma.get(name);
    if (x && x.sha === y.sha && x.dir === y.dir && x.file === y.file) continue;
    if (y.dir) {
      if (!(x && x.dir)) diffTrees(readTree, null, y.sha, `${prefix}${name}/`, out);
    } else if (y.file) out.push({ path: `${prefix}${name}`, status: x && x.file ? 'M' : 'A', sha: y.sha });
  }
  return out;
}

/** Parents before children (oldest first), following only commits that are in the pack. */
export function orderCommits(commits, head) {
  const order = [];
  const state = new Map();
  const stack = [[head, 0]];
  while (stack.length) {
    const [sha, i] = stack[stack.length - 1];
    const c = commits.get(sha);
    if (!c) { stack.pop(); continue; }
    if (i === 0 && state.get(sha)) { stack.pop(); continue; }
    state.set(sha, 1);
    if (i < c.parents.length) {
      stack[stack.length - 1][1] = i + 1;
      if (!state.get(c.parents[i])) stack.push([c.parents[i], 0]);
    } else { stack.pop(); if (state.get(sha) !== 2) { state.set(sha, 2); order.push(sha); } }
  }
  return order;
}

/**
 * Walk the window and collect per-file contribution events.
 * identify(name, email) -> person index (or -1 for ignored authors such as bots), called with real author data and
 * expected to keep it inside the caller; this function stores only person indexes and times.
 * keepPath(path) -> bool.
 * Returns { files: Map<path, { events: [personIdx, ts][], touches }>, order, stats, pairs: Map<"a\0b", n> }.
 */
export function walkHistory({ objects, head, shallow = new Set(), identify, keepPath, bulkLimit = 250, pairMax = 30 }) {
  const commits = new Map();
  for (const [sha, o] of objects) if (o.type === 'commit') commits.set(sha, parseCommit(o.data));
  const readTree = makeTreeReader(objects);
  const order = orderCommits(commits, head);
  const files = new Map(); // current path -> { events }
  const alias = new Map(); // old path -> new path (renames)
  const pairs = new Map();
  const stats = { commits: order.length, attributed: 0, merges: 0, boundary: 0, bulk: 0, bots: 0, renames: 0, noChange: 0 };
  const people = new Set();
  let first = Infinity; let last = 0;

  for (const sha of order) {
    const c = commits.get(sha);
    first = Math.min(first, c.ts); last = Math.max(last, c.ts);
    if (c.parents.length > 1) { stats.merges++; continue; }
    const parent = c.parents[0];
    if (c.parents.length === 1 && !commits.has(parent)) { stats.boundary++; continue; }
    const changes = diffTrees(readTree, parent ? commits.get(parent).tree : null, c.tree);
    if (!changes.length) { stats.noChange++; continue; }
    // Exact renames: a removed and an added file with the same contents in the same commit.
    const added = new Map();
    const removed = new Map();
    for (const ch of changes) {
      if (ch.status === 'A') { if (!added.has(ch.sha)) added.set(ch.sha, []); added.get(ch.sha).push(ch); }
      if (ch.status === 'D') { if (!removed.has(ch.sha)) removed.set(ch.sha, []); removed.get(ch.sha).push(ch); }
    }
    const movedTo = new Set();
    for (const [blob, rem] of removed) {
      const add = added.get(blob);
      if (!add) continue;
      for (let i = 0; i < Math.min(rem.length, add.length); i++) {
        const from = rem[i].path; const to = add[i].path;
        if (files.has(from)) { files.set(to, files.get(from)); files.delete(from); }
        alias.set(from, to);
        movedTo.add(to); rem[i].moved = true; stats.renames++;
      }
    }
    const bulk = changes.length > bulkLimit;
    for (const ch of changes) if (ch.status === 'D' && !ch.moved) { files.delete(ch.path); }
    if (bulk) { stats.bulk++; continue; }
    const who = identify(c.name, c.email);
    if (who < 0) { stats.bots++; continue; }
    people.add(who);
    stats.attributed++;
    const touched = [];
    for (const ch of changes) {
      if (ch.status === 'D' || movedTo.has(ch.path)) continue;
      if (!keepPath(ch.path)) continue;
      let f = files.get(ch.path);
      if (!f) { f = { events: [] }; files.set(ch.path, f); }
      f.events.push([who, c.ts]);
      touched.push(ch.path);
    }
    if (touched.length > 1 && touched.length <= pairMax) {
      for (let i = 0; i < touched.length; i++) for (let j = i + 1; j < touched.length; j++) {
        const [x, y] = touched[i] < touched[j] ? [touched[i], touched[j]] : [touched[j], touched[i]];
        const k = `${x}\0${y}`;
        pairs.set(k, (pairs.get(k) || 0) + 1);
      }
    }
  }
  const resolve = p => { let n = 0; while (alias.has(p) && n++ < 20) p = alias.get(p); return p; };
  return { files, order, stats, pairs, resolve, first: first === Infinity ? 0 : first, last, commits, readTree, people };
}
