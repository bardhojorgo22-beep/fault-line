// Doubts the leaving person never closed: comments that admit something is not understood, is a workaround or is
// unfinished, in the files they are counted as the only author of, and in the messages of their own commits. Found by
// pattern, by the program: no model is asked, and nothing is fetched (the source files are those the scan already read
// for imports, the messages are in the history it already has).
//
// What it can and cannot say: a comment in such a file was not necessarily typed by them (others may have changed the
// file), and a pattern misses doubts put in other words and can take a plain description for one.
import { fileIndex } from './repograph.js';
import { kindOf, weightOf } from './holdings.js';

export const SHOWN = 5; // on the page before the rest is folded
export const KEPT = 20; // carried in a run
const LIMIT = 260; // characters of a quote
// Comments and commit messages are written by whoever made the repository, and git puts no limit on either. These are far
// above what people write.
export const MESSAGE_LIMIT = 20_000; // characters read of one commit message
export const MESSAGES_LIMIT = 5_000_000; // and of all of one person's together: tens of thousands of ordinary messages
export const FOUND_LIMIT = 20_000; // after this many doubts no more files or messages are searched

/** Strongest first. */
export const KINDS = ['unknown', 'workaround', 'unfinished', 'todo'];

/* Where the comments are */

const HASH = /\.(py|pyi|pyw|rb|rake|gemspec)$/i;
const PYTHON = /\.(py|pyi|pyw)$/i;
const RUST = /\.rs$/i;
const LONG_LINE = 600; // minified or data: not written to be read

/** Lines of one source file that hold a comment (or a Python docstring): { line, text, alone: no code before it }. */
export function commentLines(path, source) {
  const hash = HASH.test(path);
  const python = PYTHON.test(path);
  const rust = RUST.test(path);
  const out = [];
  let state = null; // inside: 'block', 'html', a triple quote, or a backtick string
  let doc = false; // the triple quote is a docstring, not a value
  String(source).split(/\r?\n/).forEach((raw, i) => {
    if (raw.length > LONG_LINE) return;
    let text = ''; let found = false; let code = false;
    let k = 0;
    while (k < raw.length) {
      if (state === 'block' || state === 'html') {
        const end = state === 'block' ? '*/' : '-->';
        const j = raw.indexOf(end, k);
        text += raw.slice(k, j < 0 ? raw.length : j); found = true;
        if (j < 0) break;
        k = j + end.length; state = null;
      } else if (state === '"""' || state === "'''") {
        const j = raw.indexOf(state, k);
        if (doc) { text += raw.slice(k, j < 0 ? raw.length : j); found = true; } else code = true;
        if (j < 0) break;
        k = j + 3; state = null;
      } else if (state === '`') {
        code = true;
        if (raw[k] === '\\') k += 2;
        else { if (raw[k] === '`') state = null; k++; }
      } else {
        const c = raw[k];
        if (c === '\\') { code = true; k += 2; continue; }
        if (hash ? c === '#' : c === '/' && raw[k + 1] === '/') { text += raw.slice(k + (hash ? 1 : 2)); found = true; break; }
        if (!hash && c === '/' && raw[k + 1] === '*') { state = 'block'; k += 2; continue; }
        if (!hash && raw.startsWith('<!--', k)) { state = 'html'; k += 4; continue; }
        if (python && (raw.startsWith('"""', k) || raw.startsWith("'''", k))) {
          state = raw.slice(k, k + 3);
          doc = /^\s*[rRbBuU]{0,2}$/.test(raw.slice(0, k));
          if (doc) code = false;
          k += 3; continue;
        }
        if (c === '"' || (c === "'" && !rust)) { // a string: a comment mark inside it is not one
          code = true;
          for (k++; k < raw.length && raw[k] !== c; k++) if (raw[k] === '\\') k++;
          k++; continue;
        }
        if (c === '`' && !hash) { state = '`'; k++; continue; }
        if (c !== ' ' && c !== '\t') code = true;
        k++;
      }
    }
    if (!found) return;
    // The marks a comment is decorated with are not part of what it says.
    const said = text.replace(/^\s*(\*+(?!\/)|\/+!?|#+:?|!+|:(?=\s))/, '').trim();
    out.push({ line: i + 1, text: /[\p{L}\p{N}]/u.test(said) ? said : '', alone: !code });
  });
  return out;
}

const MARKER = /^(TODO|FIXME|XXX|HACK)\b/;

/** Comment lines that run on from one another. -> [[{ line, text }]] */
export function paragraphs(lines) {
  const out = [];
  let open = null; let last = -1;
  for (const l of lines) {
    if (!l.text) { open = null; continue; }
    if (!open || l.line !== last + 1 || !l.alone || MARKER.test(l.text)) out.push(open = []);
    open.push({ line: l.line, text: l.text });
    last = l.line;
  }
  return out;
}

/* What counts as a doubt */

const ADV = '(?:(?:really|entirely|completely|totally|quite|exactly|fully|100%|too|so|yet|very|actually|a hundred percent) )?';
const SURE = `not ${ADV}(?:sure|certain)\\b`;
const rx = (source, flags = 'i') => new RegExp(source, `${flags}g`);

// [kind, how weak (0 is a plain admission), pattern, which question to ask about it]
const RULES = [
  ['unknown', 0, rx("\\b(?:i|we) (?:[\\w']+ ){0,2}?(?:don't|do not|can't|cannot|couldn't|could not|didn't|did not) (?:[\\w']+ ){0,2}?understand\\b"), 'lost'],
  ['unknown', 0, rx("\\b(?:don't|do not) (?:really|fully|quite|entirely|completely|actually) understand\\b|(?:^|[.!?;:(] ?)(?:don't|do not) understand (?:why|how|what)\\b"), 'lost'],
  ['unknown', 0, rx('\\bnot (?:fully |well |entirely |quite )?understood (?:why|how)\\b|\\b(?:why|how) [^.!?]{0,60}\\bis not (?:fully |well |entirely |quite )?understood\\b'), 'cause'],
  ['unknown', 0, rx(`\\b(?:i|we)(?:'m|'re| am| are)? (?:still )?${SURE}`), 'unsure'],
  ['unknown', 0, rx(`(?:^|[.!?;:,(] ?| - |\\b(?:but|and|though|although) )(?:(?:am|still|also) )?${SURE}`), 'unsure'],
  ['unknown', 0, rx("\\b(?:i|we)(?:'m|'re| am| are) unsure\\b|(?:^|[.!?;:,(] ?)unsure (?:why|if|whether|how|what|about)\\b"), 'unsure'],
  ['unknown', 0, rx("\\b(?:unclear|not clear|isn't clear) (?:to (?:me|us) )?(?:why|if|whether|how|what)\\b"), 'cause'],
  ['unknown', 0, rx("\\b(?:i|we)(?: have| had|'ve| got)? (?:absolutely )?no (?:idea|clue)\\b|(?:^|[.!?;:,(] ?|\\bbut )no (?:idea|clue) (?:why|how|what|if|whether)\\b"), 'lost'],
  ['unknown', 0, rx("\\bi (?:don't|do not) (?:really |actually )?know\\b|\\b(?:don't|do not) (?:really |actually )?know (?:why|how this|how it|what causes|what is causing|if this|whether this)\\b"), 'unsure'],
  ['unknown', 0, rx("\\b(?:can't|cannot|couldn't|could not|haven't|have not|never) (?:been able to )?(?:figured?|worked?) out (?:why|how|what)\\b"), 'cause'],
  ['unknown', 0, rx('\\bnever (?:been able to|managed to) reproduce\\b'), 'cause'],
  ['unknown', 1, rx('\\bfor some (?:unknown |strange |weird |odd )?reason\\b|\\bfor (?:an? )?(?:unknown|strange|weird|odd|mysterious) reasons?\\b'), 'cause'],
  ['unknown', 1, rx('\\b(?:this|it|that) seems to (?:work|fix|help|do the trick|be (?:enough|needed|necessary|required))\\b|(?:^|[.!?;:,(] ?)seems to (?:work|fix|help)\\b'), 'confirm'],
  ['unknown', 1, rx('(?:^|[.!?;:(] ?)(?:is|are|do we|does|should we) [^.?!]{0,60}\\b(?:needed|necessary|required|correct)\\b[^.?!]{0,30}\\?'), 'confirm'],
  ['unknown', 1, rx("\\bi(?:'m| am) guessing\\b|\\bi guess\\b"), 'confirm'],

  ['workaround', 0, rx('\\bwork[- ]?arounds?\\b|\\bwork(?:s|ed|ing)? around\\b'), 'workaround'],
  ['workaround', 0, rx('(?<![\\w./\\\\-])(?:hack(?:s|y|ish|ery)?(?![\\w/\\\\]|-a-?thon|\\.\\w|-\\w+\\.\\w)|hack(?:ed|ing) (?:around|together|in)\\b)'), 'workaround'],
  ['workaround', 0, rx('\\bkl(?:u|oo)dg(?:e|es|ey|y)\\b|\\bkluge\\b|\\bband-?aid\\b'), 'workaround'],
  ['workaround', 1, rx('\\b(?:this|it) is (?:a bit |really |very |pretty |kind of |a little )?ugly\\b|\\bugly,? but\\b'), 'workaround'],

  ['unfinished', 0, rx('(?<![\\w./-])(?:FIXME|Fixme)(?![\\w/-]|\\.\\w)|\\bfixme ?[:(]', ''), 'unfinished'],
  // XXX also stands for "some number" or "some name": only as a mark, at the start of a sentence or before a colon.
  ['unfinished', 0, rx('(?:^|[.!?;(] )XXX(?![\\w/-]|\\.\\w)|(?<![\\w./-])XXX ?[:(]', ''), 'unfinished'],
  ['unfinished', 0, rx('\\btemporary (?:fix|hack|solution|measure|workaround)\\b|\\btemporarily (?:disabled?|skip\\w*|commented out|hard-?coded|pin\\w*)\\b'), 'unfinished'],
  ['unfinished', 0, rx("\\b(?:not|isn't|aren't) (?:yet )?(?:implemented|supported|handled) yet\\b|\\b(?:doesn't|does not) work yet\\b"), 'unfinished'],
  ['unfinished', 1, rx('\\bfor now\\b|\\bknown (?:bug|issue|problem)\\b'), 'unfinished'],

  ['todo', 0, rx('(?<![\\w./-])(?:TODOs?|@todo)(?![\\w/-]|\\.\\w)', ''), 'todo'],
  ['todo', 0, rx('(?:^|[.!?;(] )[Tt]odo ?[:(]', ''), 'todo'],
];

// "If you are not sure, pass None" tells the reader what to do; nobody is admitting anything.
const SUPPOSING = /\b(?:if|when|whenever|unless|in case)\b[^.!?;:,]*$/i;
// "Not a hack", "without workarounds", "a less hacky way".
const DENIED = /\b(?:no|not|without|less|avoid(?:s|ed|ing)?|instead of|used to (?:be|have))\s+(?:(?:a|an|the|this|that|any|such|really|another|need(?:ing)? for)\s+){0,3}$/i;
// "Use your own workaround": somebody else's.
const THEIRS = /\b(?:your|their) (?:[\w-]+ )?$/i;
// In a commit message, "remove the hack", "fix a TODO" or "was a workaround" closes the doubt.
const CLOSED = /\b(?:remov\w+|drop(?:s|ped|ping)?|delet\w+|replac\w+|revert\w*|resolv\w+|get(?:s|ting)? rid of|clean(?:s|ed|ing)? up|kill(?:s|ed|ing)?|obsolete|no longer need\w*|fix(?:es|ed|ing)?|address\w*|implement(?:s|ed|ing)?)\b(?:\s+[\w'.()-]+){0,5}\s*$|\bremov\w+ the need\b[^.!?;]*$|\b(?:was|were)(?: there)? (?:a|an|to) (?:[\w-]+ )?$/i;
const CLOSED_AFTER = /^[^!?;]{0,70}?\b(?:(?:is|are) no longer|(?:was|were|has (?:since )?been|have (?:since )?been) (?:removed|fixed|resolved|dropped))\b/i;
const NOT_A_TODO = /^[ -]?(?:list|app|application|item|mvc|manager|example|demo)s?\b/i;

/**
 * The strongest doubt in a piece of text: { kind, weak, at, end }, or null. commit: the text is a commit message.
 * revert: it is the message of a revert, which quotes what it undoes.
 */
export function doubtIn(text, { commit = false, revert = false } = {}) {
  const blank = s => ' '.repeat(s.length);
  // Code in backticks and web addresses are names, not admissions. Lengths are kept, so that places still match.
  const clean = String(text).replace(/[’‘]/g, "'").replace(/`[^`]*`/g, blank).replace(/\bhttps?:\/\/\S+/gi, blank);
  let best = null;
  for (const [kind, weak, pattern, ask] of RULES) {
    if (revert && kind !== 'unknown') continue;
    const rank = KINDS.indexOf(kind) * 10 + weak;
    if (best && rank >= best.rank) continue;
    pattern.lastIndex = 0;
    for (let m; (m = pattern.exec(clean));) {
      // The match may begin with the punctuation before the words.
      const at = m.index + /^[^\w@]*/.exec(m[0])[0].length;
      const end = m.index + m[0].length;
      const before = clean.slice(Math.max(0, at - 60), at);
      const after = clean.slice(end, end + 60);
      if (/["'“]$/.test(before) && /^["'”]/.test(after)) continue; // the word itself is being talked about
      if (kind === 'unknown' && SUPPOSING.test(clean.slice(Math.max(0, m.index - 60), at))) continue;
      if (kind === 'workaround' && (DENIED.test(before) || THEIRS.test(before))) continue;
      if (kind === 'todo' && NOT_A_TODO.test(after)) continue;
      if (commit && kind !== 'unknown' && (CLOSED.test(before) || CLOSED_AFTER.test(after))) continue;
      // “Not sure why it happens” is after a cause; “not sure this is right” is not.
      best = { rank, kind, weak, at, end, ask: ask === 'unsure' && (/\bwhy$/i.test(m[0]) || /^ (?:exactly )?(?:why|how (?:this|that|it|these|they))\b/i.test(after)) ? 'cause' : ask };
      break;
    }
  }
  return best && { kind: best.kind, weak: best.weak, at: best.at, end: best.end, ask: best.ask };
}

/* The quote */

// The look-behind before the second "\s+" starts it only at the beginning of a run of spaces. Without it, a long run
// with no mark after it was tried from every one of its places.
const BREAK = /(?<![\s.](?:e\.g|i\.e|etc|vs|cf))(?<=[.!?]["')\]]?)\s+(?=[\p{Lu}\p{N}("'`@])|(?<!\s)\s+(?=(?:TODO|FIXME|XXX|HACK)\b ?[:(])/gu;

const REFERS_BACK = /\b(?:around|for) (?:this|that|it)\b|^(?:This|That|Hence|Therefore)\b/;

/** The sentence the doubt is in, with a neighbour or two when it says too little by itself. -> [from, to] */
export function sentenceAt(text, doubt) {
  const starts = [0];
  for (const m of text.matchAll(BREAK)) starts.push(m.index + m[0].length);
  const ends = starts.map((_, i) => (i + 1 < starts.length ? starts[i + 1] : text.length));
  const i = starts.findLastIndex(s => s <= doubt.at);
  let from = starts[i]; let to = ends[i];
  const short = to - from < 70;
  // A mark like TODO begins its thought; an admission like "I don't know why" often ends one.
  // “…to work around this” says nothing without the sentence before it.
  const back = REFERS_BACK.test(text.slice(from, to));
  if (i > 0 && (short || back) && doubt.kind !== 'todo' && doubt.kind !== 'unfinished' && to - starts[i - 1] <= LIMIT) from = starts[i - 1];
  if ((short || doubt.kind === 'unknown') && i + 1 < starts.length && ends[i + 1] - from <= LIMIT) to = ends[i + 1];
  if (to - from > LIMIT) {
    // One very long sentence: a window that holds the words, cut between words.
    const lead = Math.max(from, doubt.at - 80);
    if (lead > from) from = text.indexOf(' ', lead) + 1 || lead;
    if (from > doubt.at) from = doubt.at;
    if (to - from > LIMIT) to = Math.max(doubt.end, text.lastIndexOf(' ', from + LIMIT));
  }
  return [from, from + text.slice(from, to).trimEnd().length];
}

/** The doubt in a paragraph of { line, text }, quoted word for word: { kind, weak, line, quote, cut }, or null. */
export function quoteFrom(lines, options) {
  const starts = []; let text = '';
  for (const l of lines) { if (text) text += ' '; starts.push(text.length); text += l.text; }
  if (/\b(copyright|licensed under|SPDX-License)\b/i.test(text)) return null;
  const doubt = doubtIn(text, options);
  if (!doubt) return null;
  const [from, to] = sentenceAt(text, doubt);
  const before = text.slice(0, from).trimEnd(); const after = text.slice(to).trimStart();
  const cutStart = Boolean(before) && !/[.!?:]["')\]]?$/.test(before) && !MARKER.test(text.slice(from));
  const cutEnd = Boolean(after) && !/[.!?]["')\]]?$/.test(text.slice(from, to));
  return {
    kind: doubt.kind, weak: doubt.weak, ask: doubt.ask, line: lines[starts.findLastIndex(s => s <= from)].line,
    quote: `${cutStart ? '… ' : ''}${text.slice(from, to)}${cutEnd && to - from >= LIMIT - 40 ? ' …' : ''}`,
  };
}

/* Taking people out */

// Tags of documentation comments and decorators start with "@" and are not handles.
const TAGS = /(?<![\w.+-])@(?=(?:param|arg|return|returns|type|typedef|property|throws|raises|example|since|link|see|todo|fixme|deprecated|override|overload|staticmethod|classmethod|abstractmethod|callback|template|private|public|internal|default|enum|inheritdoc|ts-ignore|ts-expect-error|functools|pytest|contextmanager|dataclass)\b)/g;
// TODO(somebody) and TODO[somebody] sign a note. An issue number or a version is not a person.
const SIGNED = /\b(TODO|FIXME|XXX|HACK|NOTE)(\s?)([([])(?!\s?(?:#?\d+|[A-Z]+-\d+|(?:gh|bpo|py|v)-?\d[\w.]*|https?:[^)\]]*)\s?[)\]])[^)\]\n]{1,60}([)\]])/g;
const DASHED = /\b(TODO|FIXME|XXX|HACK)-[a-z][\w.]{2,30}(?=\s*:)/g;
// Words that are part of somebody's name in a history and plain English or code elsewhere.
const PLAIN = new Set(['will', 'mark', 'may', 'june', 'april', 'young', 'long', 'best', 'case', 'king', 'day', 'small', 'white', 'black', 'brown', 'green', 'grant', 'read', 'ward', 'good', 'love', 'north', 'west', 'east', 'south', 'page', 'field', 'hand', 'rose', 'hope', 'major', 'price', 'sharp', 'short', 'stack', 'string', 'class', 'code', 'test', 'data', 'user', 'team', 'python', 'json', 'http']);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * scrub: the agent's own scrubber (names and handles of the history become "Contributor N"). This adds what a quoted
 * note needs on top: signed marks, every "@name", and single parts of the history's full names.
 */
export function makeQuoteScrubber(scrub, everyone = [], keep = []) {
  const spared = new Set([...PLAIN, ...keep.map(k => String(k).toLowerCase())]);
  const parts = [...new Set(everyone.flatMap(p => p.names || []).filter(n => /\s/.test(n))
    .flatMap(n => n.split(/\s+/)).filter(t => /^\p{Lu}[\p{Ll}'’-]{3,}$/u.test(t) && !spared.has(t.toLowerCase())))];
  const part = parts.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${parts.map(escape).join('|')})(?![\\p{L}\\p{N}_])`, 'gu') : null;
  return quote => {
    let s = String(quote).replace(SIGNED, '$1$2$3[person]$4').replace(DASHED, '$1-[person]');
    s = scrub(s.replace(TAGS, '\u0001'), { subject: true }).replace(/\u0001/g, '@');
    if (part) s = s.replace(part, '[person]');
    return s.replace(/\[person\](?:[ \t]+\[person\])+/g, '[person]');
  };
}

/* The question to ask before they leave */

const ASK = {
  lost: 'what happens there, what have you ruled out, and what should nobody change until it is understood?',
  cause: 'did you ever find the cause, and how would someone know it is happening again?',
  unsure: 'what made you unsure, and what breaks if the choice turns out to be wrong?',
  confirm: 'was this ever confirmed, and what breaks if it turns out to be wrong?',
  workaround: 'what exactly is this working around, and how would someone know it is safe to remove?',
  unfinished: 'what goes wrong here today, who would notice, and how did you mean to finish it?',
  todo: 'is this still wanted, and what stopped it being done?',
};

/** item.ask: which of the questions above; the kind's own when there is none. */
export function questionFor(item) {
  const where = item.type === 'commit' ? `About commit ${item.sha}` : `About line ${item.line} of \`${item.path}\``;
  return `${where}: ${ASK[item.ask] || ASK[item.kind] || ASK.lost}`;
}

/* The search */

const isoDay = ts => new Date(ts * 1000).toISOString().slice(0, 10);
const TRAILER = /^\s*((co-authored|signed-off|reviewed|acked|reported|tested|suggested|helped|authored)-by|cc|change-id|closes|refs?)\s*:/i;

/** The paragraphs of a commit message, without trailers and quoted text (which is somebody else's). */
export function messageParagraphs(message) {
  const out = [];
  let open = null;
  for (const raw of String(message).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || TRAILER.test(line) || /^(>|#|```)/.test(line)) { open = null; continue; }
    const bullet = /^([-*+]|\d+\.)\s+/.exec(line);
    // The subject stands alone, unless its sentence runs on into the next line.
    const runsOn = open && !/[.!?:]$/.test(open.at(-1).text) && /^[\p{Ll}(]/u.test(line);
    if (!open || bullet || (out.length === 1 && !runsOn)) out.push(open = []);
    open.push({ line: 1, text: bullet ? line.slice(bullet[0].length) : line });
  }
  return out;
}

const same = quote => quote.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * scan: analyzeRepo's result; walk, order, objects, contents, identifier: what its `inspect` hook hands over; who: index
 * into scan.people; scrub: from makeEvidence. -> { found, counts, read, items } with items strongest first.
 */
export function findDoubts({ scan, walk, order, objects, contents, identifier, who, scrub = t => t, keep = [], kept = KEPT }) {
  const newIndex = new Map(order.map((old, n) => [old, n]));
  const { authors } = fileIndex(scan);
  const hide = makeQuoteScrubber(scrub, identifier?.everyone() || [], keep);
  const importedBy = scan.files.map(() => 0);
  for (const [, to] of scan.deps || []) importedBy[to]++;

  const found = [];
  const sole = scan.files.map((_, i) => i).filter(i => authors[i].length === 1 && authors[i][0].p === who);
  let filesRead = 0;
  for (const i of sole) {
    if (found.length >= FOUND_LIMIT) break;
    const f = scan.files[i];
    const source = contents?.get(f.p);
    if (source === undefined) continue;
    filesRead++;
    let others = 0;
    for (const [old] of walk.files.get(f.p)?.changes || []) { const p = newIndex.get(old); if (p !== undefined && p !== who) others++; }
    const weight = weightOf(kindOf(f));
    let mine = [];
    for (const lines of paragraphs(commentLines(f.p, source))) {
      const d = quoteFrom(lines);
      if (d) mine.push({ ...d, type: 'comment', path: f.p, others, order: [1 - weight, -importedBy[i], -f.r] });
    }
    // So that one file's notes do not fill the list: its second of a kind comes after every other file's first.
    mine = mine.sort((a, b) => a.line - b.line);
    const nth = {};
    for (const x of mine) { x.nth = nth[x.kind] = (nth[x.kind] ?? -1) + 1; found.push(x); }
  }

  const present = new Set(scan.files.map(f => f.p));
  const messageOf = sha => {
    const raw = objects.get(sha)?.data?.toString('utf8') || '';
    const cut = raw.indexOf('\n\n');
    return cut < 0 ? '' : raw.slice(cut + 2);
  };
  // What a later commit reverted, whoever made it, is not left behind.
  const reverted = new Set(walk.log.map(e => /^Revert "(.+)"/.exec(messageOf(e.sha))?.[1]).filter(Boolean));
  let commitsRead = 0;
  let unread = MESSAGES_LIMIT;
  // Newest first, so that if a limit is met it is the oldest messages that are left out.
  for (let n = walk.log.length - 1; n >= 0 && unread > 0 && found.length < FOUND_LIMIT; n--) {
    const entry = walk.log[n];
    if (newIndex.get(entry.who) !== who || !entry.changes.some(([path]) => present.has(path))) continue;
    const message = messageOf(entry.sha).slice(0, MESSAGE_LIMIT);
    if (!message) continue;
    unread -= message.length;
    commitsRead++;
    const subject = message.split('\n')[0].trim();
    if (reverted.has(subject)) continue;
    const revert = /^(\w+: )?revert\b/i.test(subject);
    let best = null;
    for (const lines of messageParagraphs(message)) {
      const d = quoteFrom(lines, { commit: true, revert });
      if (d && (!best || KINDS.indexOf(d.kind) * 10 + d.weak < KINDS.indexOf(best.kind) * 10 + best.weak)) best = d;
    }
    if (best) { const { line, ...d } = best; found.push({ ...d, type: 'commit', sha: entry.sha.slice(0, 7), date: isoDay(entry.ts), nth: 0, order: [-entry.ts] }); }
  }

  // Plain admissions of not knowing first, plain TODOs last; within a kind, a comment on the code as it is now comes
  // before a message about how it was.
  const by = (a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.weak - b.weak || (a.type === 'commit') - (b.type === 'commit') || a.nth - b.nth
    || a.order.reduce((d, x, i) => d || x - b.order[i], 0) || String(a.path || a.sha).localeCompare(String(b.path || b.sha)) || (a.line || 0) - (b.line || 0);
  found.sort(by);

  const seen = new Set();
  const items = [];
  const counts = Object.fromEntries(KINDS.map(k => [k, 0]));
  for (const x of found) {
    const quote = hide(x.quote).trim();
    const key = same(quote);
    if (!key || /\[attribution line removed\]/.test(quote) || seen.has(key)) continue; // each only once
    seen.add(key);
    counts[x.kind]++;
    if (items.length >= kept) continue;
    const { order: _, nth, weak, ask, quote: raw, ...rest } = x;
    const item = { ...rest, ...(weak ? { weak } : {}), quote, ...(quote !== raw ? { edited: true } : {}) };
    items.push({ ...item, question: questionFor({ ...item, ask }) });
  }
  return {
    found: seen.size, counts,
    read: { files: filesRead, soleFiles: sole.length, commits: commitsRead, partial: Boolean(scan.fetch?.sourcesTruncated) },
    items,
  };
}
