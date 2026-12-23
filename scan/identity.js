// Who is who. Author emails are only ever used here, in memory, to tell people apart. Nothing in this module (or its
// callers) writes an email into a result, a log line or a file.
import { isBot, identityKeys, looksLikeEmail } from './classify.js';

/**
 * Parse a .mailmap (the repository's own alias list). Returns a function (name, email) -> { name, email }.
 * Supported forms:  Proper Name <commit@x>  |  <proper@x> <commit@x>  |  Proper Name <proper@x> <commit@x>
 *                   Proper Name <proper@x> Commit Name <commit@x>
 */
export function parseMailmap(source = '') {
  const byEmail = new Map(); // commit email -> { name?, email? }
  const byBoth = new Map(); // "commit name\0commit email" -> { name?, email? }
  for (const raw of String(source).split('\n')) {
    const hash = raw.indexOf('#'); // not a pattern: "#.*$" over a long line ending in "\r" took minutes
    const line = (hash < 0 ? raw : raw.slice(0, hash)).trim();
    if (!line || line.length > 500) continue; // no real mailmap line is longer
    const parts = [...line.matchAll(/([^<>]*)<([^<>]*)>/g)].map(m => ({ name: m[1].trim(), email: m[2].trim().toLowerCase() }));
    if (parts.length === 1) {
      const [p] = parts;
      if (p.email && p.name) byEmail.set(p.email, { ...byEmail.get(p.email), name: p.name });
    } else if (parts.length >= 2) {
      const [proper, commit] = parts;
      const to = { name: proper.name || undefined, email: proper.email || undefined };
      if (commit.name) byBoth.set(`${commit.name.toLowerCase()}\0${commit.email}`, to);
      else byEmail.set(commit.email, to);
    }
  }
  return (name, email) => {
    const e = String(email || '').trim().toLowerCase();
    const n = String(name || '').trim();
    const hit = byBoth.get(`${n.toLowerCase()}\0${e}`) || byEmail.get(e);
    return hit ? { name: hit.name || n, email: hit.email || e } : { name: n, email: e };
  };
}

/**
 * Merges one person's commits. Aliases are merged only where it is safe:
 *  1. the repository's .mailmap says they are the same person;
 *  2. the same email address (any capitalisation), or the same GitHub no-reply account;
 *  3. the same full name of two or more words (at least 7 characters).
 * Bots are not people (returns -1).
 *
 * Call identify.register(name, email) for every commit first, then identify(): a later commit can show that two
 * earlier identities were one person, and registering first makes the answer independent of commit order.
 */
export function makeIdentifier(mailmap = parseMailmap('')) {
  const parent = new Map(); // union-find over identity keys
  const index = new Map(); // root key -> person index
  const names = []; // person index -> Map<display name, commits>
  const primaries = new Set();
  const find = k => {
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(k) !== root) { const next = parent.get(k); parent.set(k, root); k = next; }
    return root;
  };
  const union = (a, b) => {
    let ra = find(a); let rb = find(b);
    if (ra === rb) return;
    if (index.has(rb) && !index.has(ra)) [ra, rb] = [rb, ra];
    parent.set(rb, ra);
  };
  const resolve = (rawName, rawEmail) => {
    const { name, email } = mailmap(rawName, rawEmail);
    if (isBot(name, email) || isBot(rawName, rawEmail)) return null;
    const keys = identityKeys(name, email);
    for (const k of keys) if (!parent.has(k)) parent.set(k, k);
    for (const k of keys.slice(1)) union(keys[0], k);
    primaries.add(keys[0]);
    return { name, root: find(keys[0]) };
  };
  const identify = (rawName, rawEmail) => {
    const who = resolve(rawName, rawEmail);
    if (!who) return -1;
    let i = index.get(who.root);
    if (i === undefined) { i = names.length; names.push(new Map()); index.set(who.root, i); }
    names[i].set(who.name, (names[i].get(who.name) || 0) + 1);
    return i;
  };
  identify.register = (name, email) => { resolve(name, email); };
  return {
    identify,
    /** The display name person i used most (only returned to a caller who asked to show names). */
    // Some people set their git name to their address; such a name is never returned.
    nameOf: i => [...(names[i] || [])].filter(([n]) => !n.includes('@') && !looksLikeEmail(n)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] || null,
    mergedAliases: () => Math.max(0, primaries.size - names.length),
    /** Everything the history calls each person, so the agent can REMOVE it from text. Never part of a result. */
    everyone: () => {
      const out = names.map(seen => ({ names: [...seen.keys()], handles: [], mailboxes: [] }));
      for (const k of parent.keys()) {
        const i = index.get(find(k));
        if (i === undefined) continue;
        if (k.startsWith('gh:')) out[i].handles.push(k.slice(3));
        else if (k.startsWith('e:')) out[i].mailboxes.push(k.slice(2).split('@')[0]);
        else out[i].names.push(k.slice(2));
      }
      return out;
    },
    count: () => names.length,
  };
}
