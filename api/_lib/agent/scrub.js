// Take people out of text before it goes to the model or to Sentry: email addresses, the names and handles found in
// the repository's own history (replaced by that person's "Contributor N" label), commit trailers, "thanks to …" and
// copyright or author lines. File paths get the names and addresses taken out too (scrub.path). A name that appears only
// inside a file and never in the history can get through, and the repository's own owner and name are kept: the privacy
// note on the page says so.

const EMAIL = /[^\s<>()[\]"'`,;:]{1,254}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const TRAILER = /^[ \t]*(co-authored-by|signed-off-by|reviewed-by|acked-by|reported-by|tested-by|suggested-by|helped-by|authored-by|cc|thanks)[ \t]*:.*$/gim;
const ATTRIBUTION = /^.*(\bcopyright\b|\(c\)[ \t]*\d{4}|©|@author\b|\b(authors?|maintainers?|contributors?)["']?[ \t]*[:=]).*$/gim;
const THANKS = /\b([Tt]hanks|[Tt]hank you|[Tt]hx|[Cc]redits?(?: to)?|(?:[Rr]eported|[Ss]uggested|[Cc]ontributed|[Pp]atch(?:ed)?|[Ff]ix(?:ed)?) by)(\s{0,8}:?\s{0,8}(?:to\s{1,8})?)(@[\w-]+|\p{Lu}[\p{L}'.-]+(?:[ \t]+\p{Lu}[\p{L}'.-]+){0,3})/gu;
const AT_HANDLE = /(^|[\s(])@[A-Za-z0-9][\w-]{1,38}\b/g;
// A link to somebody's profile names them, also when the handle is nowhere in the history. One part after the host is a
// profile; "owner/repo" and longer are left alone, as is the repository's own owner.
const PROFILE = /(?<![\w.-])((?:www\.)?(?:github\.com\/(?:sponsors\/)?|twitter\.com\/|x\.com\/|linkedin\.com\/in\/))(?!sponsors\/|Contributor )([A-Za-z0-9_-]+)(?![A-Za-z0-9_-]|\/[A-Za-z0-9_.-]|\.[A-Za-z0-9])/g;
/** Files that are lists of people. The agent is not allowed to read them at all. */
export const PEOPLE_FILES = /(^|\/)(authors|contributors|maintainers|credits|thanks|humans|codeowners|funding)(\.[a-z]+)?$|(^|\/)\.mailmap$/i;

// Words that are someone's git name but mean something else in code.
const COMMON = new Set(['test', 'tests', 'user', 'admin', 'root', 'code', 'main', 'master', 'none', 'null', 'unknown', 'build', 'data', 'name', 'info', 'docs', 'core', 'team', 'github', 'python', 'node', 'developer', 'server', 'client', 'will', 'mark',
  // Someone's git name can be a code host, and links to it must stay readable.
  'github.com', 'gitlab.com', 'bitbucket.org', 'sourceforge.net']);
// Mailbox names that are words, not people: "public@...", "hello@...". One of these erased the word "public" from a brief.
const MAILBOX_WORDS = new Set(['public', 'private', 'personal', 'hello', 'contact', 'mail', 'email', 'info', 'post', 'inbox', 'github', 'commit', 'commits', 'code', 'coding', 'work', 'office', 'support', 'opensource', 'developer', 'developers', 'anonymous', 'nobody', 'noreply', 'no-reply', 'python', 'software']);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bounded = (list, flags) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\p{L}\\p{N}_])`, flags) : null);

/**
 * people: [{ label, names: [], handles: [], mailboxes: [] }]; keep: words never to replace (the repository's own owner and name).
 * Returns scrub(text, { subject, prose }): pass subject: true for a commit subject, where "@someone" is always a
 * person, and prose: true for a sentence the model or the program wrote, where a line that mentions "contributor:" is
 * not an attribution line and must not be blanked. Names and addresses are taken out either way.
 * scrub.path(path) is for file paths.
 */
export function makeScrubber(people = [], { keep = [] } = {}) {
  const spared = new Set([...COMMON, ...keep.map(k => k.toLowerCase())]);
  const loose = new Map(); // lower-cased full name or long handle -> label (matched in any capitalisation)
  const exact = new Map(); // short single word -> label (matched only as written)
  for (const p of people) {
    const mailboxes = (p.mailboxes || []).filter(m => String(m).length >= 5 && !MAILBOX_WORDS.has(String(m).toLowerCase()));
    for (const raw of [...(p.names || []), ...(p.handles || []), ...mailboxes]) {
      const n = String(raw || '').trim();
      if (n.length < 4 || n.includes('@') || spared.has(n.toLowerCase())) continue;
      if (n.includes(' ') || n.length >= 7) loose.set(n.toLowerCase(), p.label);
      else exact.set(n, p.label);
    }
  }
  const looseRe = bounded([...loose.keys()], 'giu');
  const exactRe = bounded([...exact.keys()], 'gu');

  // A path is not prose. The attribution rules would blank "docs/copyright.md" whole, and a lone ordinary word is more
  // often the project's than a person's: real histories hold people who commit as "facebook", "package" or "static".
  // So from a path go full names, GitHub handles, and names that nothing else would be called (with a digit, or "." "_"
  // "-" inside). "_" ends a word as "-" does, and a full name may be written with other separators or none.
  const distinctive = n => /\s|\d|[\p{L}\p{N}][._-][\p{L}\p{N}]/u.test(n);
  const squeezed = s => s.toLowerCase().replace(/[\s._-]+/g, '');
  const inPath = new Map(); // squeezed name -> label
  const patterns = new Set();
  for (const p of people) {
    const mailboxes = (p.mailboxes || []).filter(m => !MAILBOX_WORDS.has(String(m).toLowerCase()) && distinctive(String(m)));
    for (const raw of [...(p.names || []).filter(n => distinctive(String(n || '').trim())), ...(p.handles || []), ...mailboxes]) {
      const n = String(raw || '').trim();
      if (n.length < 4 || n.length > 100 || n.includes('@') || spared.has(n.toLowerCase())) continue;
      inPath.set(squeezed(n), p.label);
      patterns.add(n.toLowerCase().split(/\s+/).map(escape).join('[\\s._-]{0,3}'));
    }
  }
  const pathRe = patterns.size ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...patterns].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;

  function scrub(text, { subject = false, prose = false } = {}) {
    let s = String(text ?? '');
    if (!prose) s = s.replace(TRAILER, '').replace(ATTRIBUTION, '[attribution line removed]');
    s = s.replace(EMAIL, '[email]');
    s = s.replace(THANKS, '$1$2[person]');
    if (subject) s = s.replace(AT_HANDLE, '$1@[person]');
    if (looseRe) s = s.replace(looseRe, m => loose.get(m.toLowerCase()) ?? '[person]');
    if (exactRe) s = s.replace(exactRe, m => exact.get(m) ?? '[person]');
    s = s.replace(PROFILE, (m, host, who) => (spared.has(who.toLowerCase()) ? m : `${host}[person]`));
    return s;
  }
  scrub.path = path => {
    const s = String(path ?? '').replace(EMAIL, '[email]');
    return pathRe ? s.replace(pathRe, m => inPath.get(squeezed(m)) ?? '[person]') : s;
  };
  return scrub;
}
