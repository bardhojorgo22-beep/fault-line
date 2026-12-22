// Who is who. Author emails are only ever used here, in memory, to tell people apart. Nothing in this module (or its
// callers) writes an email into a result, a log line or a file.
import { isBot, identityKey } from './classify.js';

/**
 * Parse a .mailmap (the repository's own alias list). Returns a function (name, email) -> { name, email }.
 * Supported forms:  Proper Name <commit@x>  |  <proper@x> <commit@x>  |  Proper Name <proper@x> <commit@x>
 *                   Proper Name <proper@x> Commit Name <commit@x>
 */
export function parseMailmap(source = '') {
  const byEmail = new Map(); // commit email -> { name?, email? }
  const byBoth = new Map(); // "commit name\0commit email" -> { name?, email? }
  for (const raw of String(source).split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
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
 */
export function makeIdentifier(mailmap = parseMailmap('')) {
  const byKey = new Map();
  const byName = new Map();
  const people = []; // { names: Map<display name, commits>, keys: Set }
  let merged = 0;
  const identify = (rawName, rawEmail) => {
    const { name, email } = mailmap(rawName, rawEmail);
    if (isBot(name, email) || isBot(rawName, rawEmail)) return -1;
    const key = identityKey(name, email);
    let i = byKey.get(key);
    const full = name.toLowerCase().replace(/\s+/g, ' ').trim();
    const safeName = full.includes(' ') && full.length >= 7;
    if (i === undefined) {
      if (safeName && byName.has(full)) { i = byName.get(full); merged++; }
      else { i = people.length; people.push({ names: new Map(), keys: new Set() }); }
      byKey.set(key, i);
    }
    if (safeName && !byName.has(full)) byName.set(full, i);
    const p = people[i];
    p.keys.add(key);
    p.names.set(name, (p.names.get(name) || 0) + 1);
    return i;
  };
  return {
    identify,
    /** The display name most used by person i (only returned to a caller who asked to show names). */
    nameOf: i => [...(people[i]?.names || [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] || null,
    mergedAliases: () => merged,
    count: () => people.length,
  };
}
