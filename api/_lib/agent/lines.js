// How quoted lines are printed. A quote that is real can still say the opposite of the file when what stands around it is
// lost: a line of code run into the "if" above it, a line inside a comment that switches it off, a sentence without its
// beginning. So code keeps its line breaks and indentation, and what was cut or stands around a quote is marked.
import { LINE_CHARS, isDefinition } from './evidence.js';

export const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// Code split over several lines is often quoted on one, so spacing and a trailing comma just inside brackets do not count.
export const compact = s => squash(s).replace(/([([{]) /g, '$1').replace(/,? ?([)\]}])/g, '$1');
/** The same for comparing: the plain and the curly quotation marks are one. Never longer or shorter than compact(). */
export const alike = s => compact(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
const LONGEST = 320;

/* Inside a comment or a string that began on a line above */

const SLASH_STAR = /\.([cm]?[jt]sx?|java|kts?|cs|c|h|cc|cpp|cxx|hh|hpp|m|mm|php|swift|scala|dart|go|rs|css|scss|less|sql|proto|gradle|groovy)$/i;
const HASH_IF = /\.(c|h|cc|cpp|cxx|hh|hpp|m|mm)$/i;
const PYTHON = /\.pyi?$/i;
const MARKUP = /\.(md|markdown|html?|xml|vue|svelte|svg)$/i;
const SHELL = /(\.(sh|bash|zsh|ksh)|(^|\/)[^./]+)$/i;
const CLOSES = { '/*': '*/', '<!--': '-->', '"""': '"""', "'''": "'''", '`': '`' };
const known = new WeakMap(); // the lines of a file -> what each stands inside of

/**
 * -> Map: line number -> the mark that opened what the line stands inside of ("/*", '"""', "<!--", "#if 0", ": <<").
 * The line that holds the opening mark is not in it: there the mark can be seen. An opening that is never closed counts for
 * nothing, and of two openings before one closing the later counts: the first was more likely part of a pattern.
 */
export function insideOf(lines, path) {
  if (known.has(lines)) return known.get(lines);
  const inside = new Map();
  known.set(lines, inside);
  const marks = SLASH_STAR.test(path) ? /\/\/|\/\*|["'`]/g : PYTHON.test(path) ? /#|"""|'''|["']/g : MARKUP.test(path) ? /<!--/g : null;
  if (marks) {
    let open = null; // { mark, line }
    lines.forEach((line, k) => {
      let at = 0;
      let end = null; // where the open mark is closed on this line, looked up again only once it has been passed
      while (at < line.length) {
        if (open) {
          if (end === null || (end >= 0 && end < at)) end = line.indexOf(CLOSES[open.mark], at);
          const again = open.mark === '/*' ? line.indexOf('/*', at) : -1;
          if (again >= 0 && (end < 0 || again < end)) { open.line = k; at = again + 2; continue; }
          if (end < 0) return;
          if (open.mark !== '`') for (let n = open.line + 1; n <= k; n++) inside.set(n + 1, open.mark);
          at = end + CLOSES[open.mark].length;
          open = null; end = null;
          continue;
        }
        marks.lastIndex = at;
        const m = marks.exec(line);
        if (!m || m[0] === '//' || m[0] === '#') return;
        at = m.index + m[0].length;
        if (CLOSES[m[0]]) { open = { mark: m[0], line: k }; continue; }
        // A string on one line. One that does not end here is an apostrophe, or part of a pattern.
        let to = at;
        while (to < line.length && to < at + LINE_CHARS && line[to] !== m[0]) to += line[to] === '\\' ? 2 : 1;
        if (line[to] === m[0]) at = to + 1;
      }
    });
  }
  if (HASH_IF.test(path)) {
    const ifs = []; // for each #if still open: the line, if it is "#if 0"
    lines.forEach((line, k) => {
      const m = /^\s*#\s*(if|ifdef|ifndef|elif|else|endif)\b\s*(.*)/.exec(line);
      if (!m) return;
      if (m[1].startsWith('if')) { ifs.push(m[1] === 'if' && /^0\s*($|\/)/.test(m[2]) ? k : null); return; }
      const from = ifs.pop();
      if (from !== null && from !== undefined) for (let n = from + 1; n < k; n++) inside.set(n + 1, '#if 0');
      if (m[1] !== 'endif') ifs.push(null);
    });
  }
  if (SHELL.test(path)) {
    let until = null; let from = 0;
    lines.forEach((line, k) => {
      if (until !== null) { if (line.trim() === until) { for (let n = from + 1; n < k; n++) inside.set(n + 1, ': <<'); until = null; } return; }
      const m = /^\s*:\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\1\s*$/.exec(line);
      if (m) { until = m[2]; from = k; }
    });
  }
  return inside;
}

/* Comments and prose */

// "*" and "#" only with a space after them: "*out = 0;" in C and "#closed = false;" in JavaScript are code.
const MARKER = /^\s*(#+[:!]?(?=\s|$)|\/\/+!?|\/\*+|\*(?=\s|$)|--(?=\s))\s?/;
const CODE = /[;{}=]|\)\s*:?\s*$|^(def|class|if|elif|else|for|while|return|import|from|const|let|var|function|public|private|try|except|raise|with)\b/;
// The space before a closing mark belongs with the mark: two runs of spaces side by side, with the mark optional
// between them, took minutes on a long line.
const ENDED = /[.!?:]["'`)\]}]*(?:\s*(?:\*\/|-->|"{3}|'{3}))?\s*$/;
const STOPPED = /[.!?]["'`)\]}]*(?:\s*(?:\*\/|-->|"{3}|'{3}))?\s*$/; // a colon leads on to what comes next
const DOCUMENT = /\.(md|markdown|rst|txt|adoc)$/i;
const DOCSTRING = /^\s*[rbu]?("{3}|'{3})/i;
// What a comment says, without the marks that make it one: "#", "//" or "*" standing alone, and {@link X}, which reads as X.
const LOOSE_MARK = /(^|\s)(?:#+[:!]?|\/\/+!?|\/\*+|\*+\/?|--)(?=\s|$)/g;
const DOC_LINK = /\{@(?:link|linkplain|code|literal) ([^{}]{1,200})\}/g;
export const wordsOnly = s => squash(String(s).replace(LOOSE_MARK, '$1').replace(DOC_LINK, '$1'));
/** A quote without the comment mark it begins with, which a completed sentence has lost in the middle. */
export const unmarked = q => q.replace(MARKER, '');

const read = new WeakMap(); // the lines of a file -> what each was found to be
/** Line n as a piece of a comment or of prose: { kind, text }, or null for anything else. */
export function words(lines, n, path) {
  if (lines[n - 1] === undefined) return null;
  if (!read.has(lines)) read.set(lines, new Map());
  const had = read.get(lines);
  if (!had.has(n)) had.set(n, wordsAt(lines, n, path));
  return had.get(n);
}
function wordsAt(lines, n, path) {
  const line = lines[n - 1].slice(0, LINE_CHARS);
  const marked = MARKER.exec(line);
  if (marked) {
    const mark = marked[1].startsWith('//') ? '//' : /^(\/\*|\*)/.test(marked[1]) ? '*' : marked[1][0];
    return { kind: mark, text: line.slice(marked[0].length).trim() };
  }
  const text = line.trim().replace(/^[rbu]?("{3}|'{3})\s*/i, '').replace(/\s*("{3}|'{3})$/, '');
  if (!text) return null;
  // Sentences stand in documents, in comments and in docstrings. Anywhere else a line of words is a command or a call.
  const prose = DOCUMENT.test(path) ? !/^([-*+|>#`=~]|\d+\.|\.\. )/.test(text) : !CODE.test(text) && (DOCSTRING.test(line) || insideOf(lines, path).has(n));
  return prose ? { kind: line.length - line.trimStart().length, text } : null;
}

const pieces = (lines, from, to, path) => Array.from({ length: to - from + 1 }, (_, i) => words(lines, from + i, path));
const isComment = list => list.every(w => typeof w?.kind === 'string');
const isProse = list => list.every(w => w && w.kind === list[0].kind);
const joined = (lines, from, to, path) => squash(pieces(lines, from, to, path).map((w, i) => (i ? w.text : lines[from - 1].slice(0, LINE_CHARS)) + (lines[from + i - 1].length > LINE_CHARS ? ' …' : '')).join(' '));

/** Lines `from` to `to` hold the quote. -> { from, to } of the whole sentence, as far as it was shown and is short enough. */
function sentenceAround(lines, shown, from, to, path) {
  const at = n => (shown.has(n) ? words(lines, n, path) : null);
  let start = from;
  let end = to;
  if (!at(from) || !at(to)) return { from, to };
  const short = (a, b) => joined(lines, a, b, path).length <= LONGEST;
  while (start > from - 3) {
    const before = at(start - 1);
    if (!before?.text || before.kind !== at(from).kind || ENDED.test(before.text) || !short(start - 1, end)) break;
    start--;
  }
  while (end < to + 3 && !ENDED.test(lines[end - 1].trim())) {
    const next = at(end + 1);
    if (!next?.text || next.kind !== at(to).kind || !short(start, end + 1)) break;
    end++;
  }
  return { from: start, to: end };
}

/** Where the comment that runs into line n begins, at most two lines further up. */
export function commentStart(lines, n, path) {
  let from = n;
  while (from > n - 2) {
    const [before, here] = [words(lines, from - 1, path), words(lines, from, path)];
    if (typeof here?.kind !== 'string' || !before?.text || before.kind !== here.kind || ENDED.test(before.text)) break;
    from--;
  }
  return from;
}

/** Lines `from` to `to` as code: every line on its own, the common indentation taken off, and "…" where it is cut. */
function asCode(lines, from, to) {
  const all = lines.slice(from - 1, to).filter(l => l.trim()).map(l => l.slice(0, LINE_CHARS).trimEnd() + (l.length > LINE_CHARS ? ' …' : ''));
  const margin = Math.min(...all.map(l => l.length - l.trimStart().length));
  const out = [];
  for (const line of all) {
    if (out.length && out.join(' ').length + line.length > 2 * LONGEST) { out.push('…'); break; }
    out.push(line.slice(margin).replace(/^\t+/, t => '  '.repeat(t.length)));
  }
  return out.join('\n');
}

/** A long line, or a comment too long to print: the sentence around the quote, with "…" where it is cut. */
function sentenceOf(whole, said) {
  const text = compact(whole);
  const at = Math.max(0, alike(whole).indexOf(said));
  const until = at + said.length;
  const before = [...text.slice(0, at).matchAll(/[.!?]["')\]]*\s/g)].at(-1);
  const start = before && at - (before.index + before[0].length) <= LONGEST ? before.index + before[0].length : 0;
  const ends = /[.!?]["')\]]*(?=\s|$)/.exec(text.slice(Math.max(until - 1, 0)));
  const stop = Math.min(ends ? Math.max(until - 1, 0) + ends.index + ends[0].length : text.length, start + 2 * LONGEST);
  return `${start ? '… ' : ''}${text.slice(start, stop)}${stop < text.length ? ' …' : ''}`;
}

/** What a printed quote stands inside of, in front of it, unless its first line shows that by itself. */
export function framed(quote, lines, from, path) {
  const mark = insideOf(lines, path).get(from);
  return !mark || MARKER.test(lines[from - 1]) ? quote : `${mark} …\n${quote}`;
}

/**
 * Lines `from` to `to` hold the quote `said`. -> { from, quote, whole }: how it is printed, from which line, and whether a
 * sentence was completed around it. alone: these words stand in one place only of what was read. Otherwise nothing is
 * added from around them: what follows the first place may be the opposite of what follows the one the claim is about.
 */
export function printed(lines, shown, from, to, path, { said = '', alone = true } = {}) {
  const list = pieces(lines, from, to, path);
  if (!isComment(list) && !isProse(list)) return { from, whole: false, quote: framed(from === to ? oneLine(lines, from, said) : asCode(lines, from, to), lines, from, path) };
  const at = alone ? sentenceAround(lines, shown, from, to, path) : { from, to };
  const text = joined(lines, at.from, at.to, path);
  if (text.length > LONGEST) return { from: at.from, whole: false, quote: framed(sentenceOf(text, said), lines, at.from, path) };
  // Where the sentence began further up, or goes on further down, and could not be printed whole, that is marked.
  const before = words(lines, at.from - 1, path);
  const after = words(lines, at.to + 1, path);
  const cutAbove = before?.text && before.kind === words(lines, at.from, path).kind && !STOPPED.test(before.text);
  const cutBelow = after?.text && after.kind === words(lines, at.to, path).kind && !ENDED.test(lines[at.to - 1].trim());
  const mark = MARKER.exec(text)?.[0] ?? '';
  return { from: at.from, whole: at.from !== from || at.to !== to,
    quote: framed(`${cutAbove ? `${mark}… ${text.slice(mark.length)}` : text}${cutBelow ? ' …' : ''}`, lines, at.from, path) };
}
const oneLine = (lines, n, said) => {
  const line = squash(lines[n - 1].slice(0, LINE_CHARS)) + (lines[n - 1].length > LINE_CHARS ? ' …' : '');
  return line.length <= LONGEST ? line : sentenceOf(line, said);
};

/* The code under a line */

// A signature or a condition shows that something exists, not what it does: that stands on the lines beneath it. Writers
// often stop at that first line, so the program takes the start of its block with it, from lines the agent was shown.
// Every pattern here is run on one line of at most LINE_CHARS characters.
const CODE_FILE = /\.([cm]?[jt]sx?|py|rb|go|rs|java|kts?|cs|c|h|cc|cpp|cxx|hh|hpp|m|mm|php|swift|scala|dart|lua|exs?)$/i;
const COMMENT = /^\s*(#|\/\/|\/\*|\*|--)/;
const CONDITION = /^\s*(\}\s*)?(else\s+)?(if|elif|unless|for|foreach|while|switch|match|case|when)\b/;
const OPENS = /([{:]|=>|\bdo(\s*\|[^|]*\|)?)$/; // a line that ends like this has its body below
const STATEMENT = /;\s*(\/\/.*|\/\*.*)?$/; // a whole statement, or a declaration with no body, as in a C header
const DECORATOR = /^\s*@[\w.]+(\(.*\))?\s*$/;
// At the header's own depth, these still belong to it: a brace on its own line, the end of a signature spread over lines.
const CARRIES_ON = /^\s*([{)\]]|->|=>|\}\s*[:)].*\{\s*$)/;
const UNDER = { lines: 10, chars: 480 }; // at most this much is added, and the whole quote stays this short
export const REACH = UNDER.lines;

const isHeader = (line, path) => !COMMENT.test(line) && !STATEMENT.test(line)
  && (DECORATOR.test(line) || CONDITION.test(line) || OPENS.test(line.trimEnd()) || isDefinition(path, line));

/**
 * Lines `from` to `to` hold the quote. If one of them opens a block -> { from, quote } with what follows in that block
 * added, as far as it was shown, short of line `stop` and as the limits allow; else null. The block ends where the
 * indentation comes back.
 */
export function codeUnder(lines, shown, from, to, path, stop = Infinity) {
  if (!CODE_FILE.test(path)) return null;
  const at = n => (lines[n - 1] ?? '').slice(0, LINE_CHARS);
  const depth = s => s.length - s.trimStart().length;
  const upTo = n => squash(lines.slice(from - 1, n).map(l => l.slice(0, LINE_CHARS)).join(' '));
  let head = from;
  while (head <= to && !isHeader(at(head), path)) head++;
  if (head > to) return null;
  let name = head; // a decorator says nothing without the definition under it, which stands at the same depth
  while (DECORATOR.test(at(name)) && shown.has(name + 1)) name++;
  const base = depth(at(name));
  let end = to;
  for (let n = head + 1; n <= to + UNDER.lines && n < stop && n <= lines.length && shown.has(n); n++) {
    const line = at(n);
    if (!line.trim()) continue;
    if (n > name && depth(line) <= base && !(depth(line) === base && CARRIES_ON.test(line))) break;
    if (n <= to) continue;
    if (upTo(n).length > UNDER.chars) break;
    end = n;
  }
  return end > to ? { from, quote: framed(asCode(lines, from, end), lines, from, path) } : null;
}
