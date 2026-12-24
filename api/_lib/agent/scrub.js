// Take people out of text before it goes to the model or to Sentry: email addresses, the names and handles found in
// the repository's own history (replaced by that person's "Contributor N" label), commit trailers, "thanks to …" and
// copyright or author lines. File paths get the names and addresses taken out too (scrub.path). A name that appears only
// inside a file and never in the history can get through, and the repository's own owner and name are kept: the privacy
// note on the page says so.

const EMAIL = /[^\s<>()[\]"'`,;:]{1,254}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const TRAILER = /^[ \t]*(co-authored-by|signed-off-by|reviewed-by|acked-by|reported-by|tested-by|suggested-by|helped-by|authored-by|cc|thanks)[ \t]*:.*$/gim;
// "author == request.user" and "author := load()" are code, not a credit; next to a quoted name they still are one.
const ATTRIBUTION = /^.*(\bcopyright\b|\(c\)[ \t]*\d{4}|©|@author\b|\b(authors?|maintainers?|contributors?)["']?[ \t]*[:=](?!=(?!=?[ \t]*["'`]))).*$/gim;
const THANKS = /\b([Tt]hanks|[Tt]hank you|[Tt]hx|[Cc]redits?(?: to)?|(?:[Rr]eported|[Ss]uggested|[Cc]ontributed|[Pp]atch(?:ed)?|[Ff]ix(?:ed)?) by)((?:\s{1,8}|\s{0,8}:\s{0,8})(?:to\s{1,8})?)(?!Contributor \d)(@[\w-]+|\p{Lu}[\p{L}'.-]+(?:[ \t]+\p{Lu}[\p{L}'.-]+){0,3})/gu;
// "this@MainActivity.finish()" is Kotlin, not an address.
const LABEL_AT = /^(this|super|return|break|continue)@/;
// Pages of GitHub itself, not people.
const GITHUB_PAGES = new Set(['about', 'actions', 'advisories', 'apps', 'blog', 'codespaces', 'collections', 'contact', 'copilot', 'customer-stories', 'enterprise', 'events', 'explore', 'features', 'issues', 'join', 'login', 'marketplace', 'mobile', 'new', 'notifications', 'orgs', 'organizations', 'pricing', 'pulls', 'readme', 'search', 'security', 'settings', 'signup', 'site', 'stars', 'team', 'topics', 'trending', 'users']);
// Between two parts of a name: a space or the like, or a line break and the mark that begins the next line of a comment.
const GAP = '(?:[\\s._-]{1,3}|[ \\t]{0,8}\\r?\\n[ \\t]{0,40}(?:\\/\\/+|#+|\\*+|--)?[ \\t]{0,8})';
const BREAK = /[ \t]*\r?\n[ \t]*(?:\/\/+|#+|\*+|--)?/;
const AT_HANDLE = /(^|[\s(])@[A-Za-z0-9][\w-]{1,38}\b/g;
// A link to somebody's profile names them, also when the handle is nowhere in the history. One part after the host is a
// profile; "owner/repo" and longer are left alone, as is the repository's own owner.
const PROFILE = /(?<![\w.-])((?:www\.)?(?:github\.com\/(?:sponsors\/)?|twitter\.com\/|x\.com\/|linkedin\.com\/in\/))(?!sponsors\/|Contributor )([A-Za-z0-9_-]+)(?![A-Za-z0-9_-]|\/[A-Za-z0-9_.-]|\.[A-Za-z0-9])/g;
/** Files that are lists of people. The agent is not allowed to read them at all. */
export const PEOPLE_FILES = /(^|\/)(authors|contributors|maintainers|credits|thanks|humans|codeowners|funding)(\.[a-z]+)?$|(^|\/)\.mailmap$/i;

// Words that are someone's git name but mean something else in code.
const COMMON = new Set(['test', 'tests', 'user', 'admin', 'root', 'code', 'main', 'master', 'none', 'null', 'unknown', 'build', 'data', 'name', 'info', 'docs', 'core', 'team', 'github', 'python', 'node', 'developer', 'server', 'client', 'will', 'mark',
  // Words of the languages themselves: someone who commits as "error" turned every Go "error" into "Contributor 168".
  'error', 'errors', 'string', 'number', 'boolean', 'bool', 'byte', 'bytes', 'char', 'float', 'double', 'long', 'short', 'void', 'true', 'false', 'undefined', 'self', 'this', 'super', 'object', 'array', 'list', 'dict', 'class', 'struct', 'interface', 'enum', 'type', 'func', 'function', 'return', 'package', 'import', 'export', 'default', 'public', 'private', 'protected', 'static', 'const', 'final', 'async', 'await', 'break', 'case', 'catch', 'continue', 'else', 'finally', 'switch', 'throw', 'while', 'with', 'yield', 'value', 'values', 'index', 'length', 'context', 'request', 'response', 'module', 'require', 'print', 'println',
  // Someone's git name can be a code host, and links to it must stay readable.
  'github.com', 'gitlab.com', 'bitbucket.org', 'sourceforge.net']);
// Mailbox names that are words, not people: "public@...", "hello@...". One of these erased the word "public" from a brief.
const MAILBOX_WORDS = new Set(['public', 'private', 'personal', 'hello', 'contact', 'mail', 'email', 'info', 'post', 'inbox', 'github', 'commit', 'commits', 'code', 'coding', 'work', 'office', 'support', 'opensource', 'developer', 'developers', 'anonymous', 'nobody', 'noreply', 'no-reply', 'python', 'software']);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bounded = (list, flags) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.sort((a, b) => b.length - a.length).map(n => n.split(/\s+/).map(escape).join(GAP)).join('|')})(?![\\p{L}\\p{N}_])`, flags) : null);

/**
 * people: [{ label, names: [], handles: [], mailboxes: [] }]; keep: words never to replace (the repository's own owner and name).
 * Returns scrub(text, { subject, prose }): pass subject: true for a commit subject, where "@someone" is always a
 * person, and prose: true for a sentence the model or the program wrote, where a line that mentions "contributor:" is
 * not an attribution line and must not be blanked. Names and addresses are taken out either way.
 * scrub.path(path) is for file paths.
 */
export function makeScrubber(people = [], { keep = [] } = {}) {
  const kept = keep.map(k => k.toLowerCase());
  // The project's own name with a version or a language on the end is the project, not a person ("jinja2" in pallets/jinja,
  // where it is also the name of the package's folder).
  const ownName = new RegExp(`^(?:${kept.filter(k => k.length >= 3).map(escape).join('|') || '(?!)'})[-_.]?(?:\\d{1,2}|js|py|rb|go|rs|ts|php|java)$`);
  const spared = { has: name => COMMON.has(name) || kept.includes(name) || ownName.test(name) };
  const joined = s => s.toLowerCase().replace(/[\s._\-/#*]+/g, '');
  const loose = new Map(); // lower-cased full name or long handle -> label (matched in any capitalisation)
  const looseKeys = new Map(); // the same without what stands between its parts
  const exact = new Map(); // short single word -> label (matched only as written)
  for (const p of people) {
    const mailboxes = (p.mailboxes || []).filter(m => String(m).length >= 5 && !MAILBOX_WORDS.has(String(m).toLowerCase()));
    for (const raw of [...(p.names || []), ...(p.handles || []), ...mailboxes]) {
      const n = String(raw || '').trim();
      if (n.length < 4 || n.includes('@') || spared.has(n.toLowerCase())) continue;
      if (n.includes(' ') || n.length >= 7) { loose.set(n.toLowerCase(), p.label); looseKeys.set(joined(n), p.label); }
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
    s = s.replace(EMAIL, m => (LABEL_AT.test(m) ? m : '[email]'));
    s = s.replace(THANKS, '$1$2[person]');
    if (subject) s = s.replace(AT_HANDLE, '$1@[person]');
    // A name that ran over two lines leaves its line break behind, so that no line changes its number.
    if (looseRe) s = s.replace(looseRe, m => (loose.get(m.toLowerCase()) ?? looseKeys.get(joined(m)) ?? '[person]') + (BREAK.exec(m)?.[0] ?? ''));
    if (exactRe) s = s.replace(exactRe, m => exact.get(m) ?? '[person]');
    s = s.replace(PROFILE, (m, host, who) => (spared.has(who.toLowerCase()) || (host.includes('github.com/') && !host.includes('sponsors/') && GITHUB_PAGES.has(who.toLowerCase())) ? m : `${host}[person]`));
    return s;
  }
  scrub.path = path => {
    // A file name may hold line breaks, which would let it write lines of its own into a prompt.
    const s = String(path ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '\ufffd').replace(EMAIL, '[email]');
    return pathRe ? s.replace(pathRe, m => inPath.get(squeezed(m)) ?? '[person]') : s;
  };
  return scrub;
}
