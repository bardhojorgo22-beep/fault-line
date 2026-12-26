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
  // Test, user, administrator, anonymous, unknown, developer, author, and what follows a name in Japanese.
  '测试', '測試', '用户', '用戶', '使用者', '管理员', '管理員', '匿名', '未知', '开发', '开发者', '開發者', '作者', 'テスト', 'ユーザー', '管理者', '不明', '開発', '開発者', 'さん', 'くん', 'ちゃん', '테스트', '사용자', '관리자', '익명', '개발자', '작성자',
  // Someone's git name can be a code host, and links to it must stay readable.
  'github.com', 'gitlab.com', 'bitbucket.org', 'sourceforge.net']);
// Mailbox names that are words, not people: "public@...", "hello@...". One of these erased the word "public" from a brief.
const MAILBOX_WORDS = new Set(['public', 'private', 'personal', 'hello', 'contact', 'mail', 'email', 'info', 'post', 'inbox', 'github', 'commit', 'commits', 'code', 'coding', 'work', 'office', 'support', 'opensource', 'developer', 'developers', 'anonymous', 'nobody', 'noreply', 'no-reply', 'python', 'software']);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Scripts that put no space between words. A name in them has no edges to look for, and two letters can be all of it.
const DENSE = '[\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}ー\\p{sc=Hangul}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}]';
// One word, or one letter of such a script (a Korean one can be stored in pieces).
const WORD = `[\\u1100-\\u115f][\\u1160-\\u11a7][\\u11a8-\\u11ff]?|${DENSE}\\p{M}*|[[\\p{L}\\p{N}\\p{M}]--${DENSE}]+`;
const IS_DENSE = new RegExp(`^${DENSE}`, 'v');
const DENSE_RUN = new RegExp(`${DENSE}(?:[\\s.·・＝\\-]{0,3}[${DENSE}\\p{M}])+`, 'gv');
// Between two parts of a name: a space or the like, or a line break and the mark that begins the next line of a comment.
const LINE = '[ \\t]{0,8}(?:-->|\\*\\/)?[ \\t]{0,8}(?:\\r\\n?|\\n)[ \\t]{0,40}(?:<!--|\\/\\*+!?|\\/\\/+!?|#+!?|\\*+|--+|;+|%+|>(?:[ \\t]?>){0,4})?';
const GAP = new RegExp(`^(?:[^\\S\\r\\n]{1,8}|[^\\S\\r\\n]?[._·・＝-]{1,3}[^\\S\\r\\n]?|[._-]?${LINE}[ \\t]{0,8})$`);
const BREAK = new RegExp(LINE);
// "José" is also written "Jose". These letters are not a plain one with a mark on it, so they need a list.
const PLAIN = { ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE' };
const plain = s => (/^(?:[\x00-\x7f]*|[\u3040-\u3096\u30a0-\u30ff\u4e00-\u9fff\uac00-\ud7a3])$/.test(s) ? s
  : s.normalize('NFD').replace(/[\u0300-\u036f\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu, '').replace(/[øØłŁđĐıßæÆœŒ]/g, c => PLAIN[c]).normalize('NFC'));
const fold = s => plain(s).toLowerCase();
const WORDS = new RegExp(WORD, 'gv');
const TAIL = /[^\p{L}\p{N}\p{M}]*$/u;
const wordsOf = s => s.match(WORDS) || [];
const several = s => /\s/.test(s) && wordsOf(s).length > 1;

/** The names in what a history calls somebody: "Xiaohu Wang (王小虎)" holds two, and each is used without the other. */
function namesIn(raw) {
  const s = String(raw || '').trim().slice(0, 100).replace(/\s+/g, ' ');
  if (s.includes('@')) return [];
  const dense = (s.match(DENSE_RUN) || []).filter(n => wordsOf(n).length > 1);
  const parts = s.replace(DENSE_RUN, '|').split(/[|()[\]{}<>"“”/,]/).filter(several);
  // With and without what stands after the last letter: "zora-" is a handle that GitHub allows.
  return [...dense, ...(dense.length ? [] : [s]), ...parts].map(n => n.replace(/^[^\p{L}\p{N}]+/u, '')).flatMap(n => (/[\p{L}\p{N}\p{M}]$/u.test(n) ? [n] : [n.replace(TAIL, ''), n]));
}

/**
 * Names to look up while a text is read word by word. One pattern with every name in it took a second for a history of
 * 20,000 people, and with enough full names it was too large to be a pattern at all. snake: "_" ends a word.
 */
function makeNames({ snake = false } = {}) {
  // The beginning of a name, up to each of its words -> null, or whose name it is when it ends there. All gaps are
  // written as one space, so that a text can go on in one way only.
  const known = new Map();
  const words = new RegExp(WORD, 'gv');
  const step = new RegExp(`([^\\p{L}\\p{N}\\p{M}]{0,80})(${WORD})`, 'vy');
  const between = (gap, word) => (!gap ? '' : gap === ' ' || GAP.test(gap) ? (IS_DENSE.test(word) ? '' : ' ') : gap.replace(/\s+/g, '').replace(/[’‘]/g, "'"));

  /** full: found with any gaps, next to "_", and in "ZoraQuillfeatherPatch". exact: only in the capitals it has here. */
  function add(name, label, { full = false, exact = false } = {}) {
    let key = ''; let end = 0;
    for (const m of [...name.matchAll(WORDS)].slice(0, 24)) {
      key += (key && between(name.slice(end, m.index), m[0])) + fold(m[0]);
      end = m.index + m[0].length;
      if (!known.has(key)) known.set(key, null);
    }
    const whose = known.get(key) ?? {};
    const [tail] = TAIL.exec(name);
    if (/^[-_.)\]]{1,2}$/.test(tail)) (whose.tails ??= new Set([''])).add(tail);
    if (full) whose.full = label; else if (exact) (whose.exact ??= new Map()).set(plain(name), label); else (whose.word ??= new Map()).set(fold(name), label);
    known.set(key, whose);
  }

  /** The longest name that begins with this word. */
  function nameAt(text, word, from) {
    let key = fold(word); let to = from + word.length; let breaks = ''; let found = null;
    for (;;) {
      const whose = known.get(key);
      if (whose === undefined) return found;
      for (const tail of whose ? whose.tails ?? [''] : []) {
        const end = to + tail.length;
        if (tail && (!text.startsWith(tail, to) || /[\p{L}\p{N}_]/u.test(text[end] ?? ''))) continue;
        const free = snake || (text[from - 1] !== '_' && text[end] !== '_');
        const label = whose.full ?? (free ? whose.word?.get(fold(text.slice(from, end))) ?? whose.exact?.get(plain(text.slice(from, end))) : undefined);
        if (label) found = { from, to: end, label, breaks };
      }
      step.lastIndex = to;
      const [all, gap, next] = step.exec(text) ?? [];
      if (!all || (/^\s\s|[\r\n]/.test(gap) && !GAP.test(gap))) return found;
      key += between(gap, next) + fold(next);
      if (gap.length > 0) breaks += BREAK.exec(gap)?.[0] ?? '';
      to += all.length;
    }
  }

  /** A full name inside a longer word: "ZoraQuillfeatherPatch". */
  function nameInside(word, from) {
    if (word.length > 200 || !/\p{Ll}\p{Lu}/u.test(word)) return null;
    const parts = word.split(/(?<=\p{Ll})(?=[\p{Lu}\p{N}])|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{N})(?=\p{L})/u);
    for (let i = 0; i < parts.length - 1; from += parts[i++].length) {
      for (let j = Math.min(parts.length, i + 6); j > i + 1; j--) {
        const run = parts.slice(i, j).join('');
        const label = known.get(fold(run))?.full;
        if (label) return { from, to: from + run.length, label, breaks: '' };
      }
    }
    return null;
  }

  function hide(text) {
    if (!known.size) return text;
    let out = ''; let done = 0;
    words.lastIndex = 0;
    for (let m; (m = words.exec(text));) {
      const hit = nameAt(text, m[0], m.index) ?? nameInside(m[0], m.index);
      if (!hit) continue;
      // A name that ran over two lines leaves its line break behind, so that no line changes its number. A digit after
      // the name must not turn "Contributor 1" into "Contributor 12".
      out += text.slice(done, hit.from) + hit.label + (/\p{N}/u.test(text[hit.to]) ? ' ' : '') + hit.breaks;
      done = words.lastIndex = hit.to;
    }
    return out + text.slice(done);
  }
  return { add, hide };
}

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
  const spared = name => COMMON.has(name) || kept.includes(name) || ownName.test(name);
  // A path is not prose. The attribution rules would blank "docs/copyright.md" whole, and a lone ordinary word is more
  // often the project's than a person's: real histories hold people who commit as "facebook", "package" or "static".
  // So from a path go full names, GitHub handles, and names that nothing else would be called (with a digit, or "." "_"
  // "-" inside, or in a script like Chinese). "_" ends a word as "-" does.
  const distinctive = n => /\s|\d|[\p{L}\p{N}][._-][\p{L}\p{N}]/u.test(n) || IS_DENSE.test(n);
  const inText = makeNames();
  const inPath = makeNames({ snake: true });
  for (const p of people) {
    for (const [kind, list] of Object.entries({ name: p.names, handle: p.handles, mailbox: p.mailboxes })) {
      for (const n of (list || []).flatMap(namesIn)) {
        const low = fold(n); const dense = IS_DENSE.test(n); const full = dense || several(n);
        if ((dense ? wordsOf(n).length < 2 : n.length < 4) || spared(n.toLowerCase()) || spared(low) || (kind === 'mailbox' && MAILBOX_WORDS.has(low))) continue;
        // A short word on its own is a name only as it is written: "Mark", not "mark".
        if (kind !== 'mailbox' || n.length >= 5) inText.add(n, p.label, { full, exact: !full && n.length < 7 });
        if (kind === 'handle' || distinctive(n)) inPath.add(n, p.label, { full });
        // "ZoraQuillfeather" is Zora Quillfeather, but "like" is not Li Ke.
        const one = wordsOf(n).join('');
        if (dense || !full || one.length < 4 || spared(fold(one)) || wordsOf(low).every(w => COMMON.has(w))) continue;
        inText.add(one, p.label, one.length < 7 ? { exact: true } : { full: true });
        inPath.add(one, p.label, { full: true });
      }
    }
  }

  function scrub(text, { subject = false, prose = false } = {}) {
    let s = String(text ?? '');
    if (!prose) s = s.replace(TRAILER, '').replace(ATTRIBUTION, '[attribution line removed]');
    s = s.replace(EMAIL, m => (LABEL_AT.test(m) ? m : '[email]'));
    s = s.replace(THANKS, '$1$2[person]');
    if (subject) s = s.replace(AT_HANDLE, '$1@[person]');
    s = inText.hide(s);
    s = s.replace(PROFILE, (m, host, who) => (spared(who.toLowerCase()) || (host.includes('github.com/') && !host.includes('sponsors/') && GITHUB_PAGES.has(who.toLowerCase())) ? m : `${host}[person]`));
    return s;
  }
  scrub.path = path => {
    // A file name may hold line breaks, which would let it write lines of its own into a prompt.
    const s = String(path ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '\ufffd').replace(EMAIL, '[email]');
    return inPath.hide(s);
  };
  return scrub;
}
