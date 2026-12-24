// The verification step. Plain code, no model: every citation in a brief must point at something that exists in the
// repository AND was shown to the agent, and a quote must appear word for word. It checks that the evidence is real,
// not that the conclusion follows from it.

import { LINE_CHARS, isDefinition } from './evidence.js';

export const SECTIONS = ['at_risk', 'how_it_works', 'questions'];
const MIN_QUOTE = 8;
const QUOTE_LINES = 12; // a quote may run over this many consecutive lines
const MAX_CITATIONS = 6; // per claim: any further one is neither checked nor shown
const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/** The first of these fields that holds a sentence. Models sometimes file a question as a "claim". */
const sentence = (item, ...fields) => fields.find(f => typeof item?.[f] === 'string' && item[f].trim()) || null;
// Code split over several lines is often quoted on one, so spacing and a trailing comma just inside brackets do not count.
export const compact = s => squash(s).replace(/([([{]) /g, '$1').replace(/,? ?([)\]}])/g, '$1');
const stripNumber = s => String(s ?? '').replace(/^\s*\d+\|\s?/, '');
const cut = (s, n) => String(s ?? '').slice(0, n);

// A quote copied from JSON-encoded text carries its escapes ("\n", "\""), so that form is tried as well as the plain one.
const unescaped = s => s.replace(/\\([ntr"'\\])/g, (_, c) => ({ n: '\n', t: ' ', r: '' }[c] ?? c));
const quoteForms = raw => {
  const s = String(raw ?? '');
  return [s, unescaped(s)].map(f => squash(f.split('\n').map(stripNumber).join(' ')));
};

// Models sometimes leave the type out. It follows from the fields, and the citation is then checked as that type.
const typeOf = c => c.type || (c.sha ? 'commit' : c.contributor ? 'authorship' : c.quote && c.path ? 'file' : undefined);

const no = (kind, reason) => ({ ok: false, kind, reason }); // kind: a stable code, reason: the sentence

/** One citation -> { ok: true, citation } or { ok: false, kind, reason }. */
async function checkCitation(c, evidence, seen) {
  if (!c || typeof c !== 'object') return no('not_a_citation', 'not a citation');
  // The model's name for a file may have a person's name taken out of it: `path` is the file, `named` what it is told.
  const path = evidence.real(c.path);
  const named = evidence.shown(path);
  const type = typeOf(c);
  if (type === 'authorship') {
    const who = evidence.labelToIndex.get(c.contributor);
    if (!evidence.has(path)) return no('no_such_file', `no such file: ${cut(named, 100)}`);
    if (who === undefined) return no('no_such_contributor', `no such contributor: ${cut(c.contributor, 40)}`);
    if (!evidence.isAuthorOrToucher(path, who)) return no('never_changed', `${c.contributor} never changed ${named}`);
    if (!seen.authorship.has(`${path}\0${c.contributor}`)) return no('history_not_retrieved', `authorship of ${named} was never retrieved`);
    return { ok: true, citation: { type: 'authorship', path, contributor: c.contributor } };
  }
  if (type === 'file') {
    if (!evidence.has(path)) return no('no_such_file', `no such file: ${cut(named, 100)}`);
    const shown = seen.files.get(path);
    if (!shown) return no('never_read', `${named} was never read`);
    const [plain, fromJson] = quoteForms(c.quote);
    if (fromJson.length < MIN_QUOTE) return no('quote_too_short', `the quote from ${named} is missing or too short to check`);
    const lines = (await evidence.text(path)).split('\n');
    // The quote may span a few lines; find where it starts among the lines that were actually shown.
    const span = (from, to) => compact(lines.slice(from - 1, to).map(l => l.slice(0, LINE_CHARS)).join(' '));
    // A comment that runs over lines is often quoted without the mark that begins each one. Only for lines that are all
    // comments: code is never stitched together this way.
    const commented = (from, to) => {
      const parts = lines.slice(from - 1, to).map(l => words(l.slice(0, LINE_CHARS), path));
      return parts.every(w => typeof w?.kind === 'string') ? compact(parts.map(w => w.text).join(' ')) : '';
    };
    for (const [read, asQuoted] of [[span, q => q], [commented, q => q.replace(MARKER, '')]]) {
      for (const n of [...shown].sort((a, b) => a - b)) {
        for (let k = n; k < n + QUOTE_LINES && shown.has(k); k++) {
          const found = [plain, fromJson].find(q => q && asQuoted(q) && read(n, k).includes(compact(asQuoted(q))));
          if (!found) continue;
          const said = asQuoted(found);
          // The search window opened on line n; the quote begins on the last line from which it can still be read whole.
          let line = n;
          while (line < k && read(line + 1, k).includes(compact(said))) line++;
          const whole = completeSentence(lines, shown, line, k, path);
          return { ok: true, escaped: found !== plain, citation: { type: 'file', path, quote: whole?.quote ?? cut(said, 200), line: whole?.from ?? line },
            from: whole?.from ?? line, to: k, grow: whole ? null : stop => codeUnder(lines, shown, line, k, path, stop) };
        }
      }
    }
    return no('quote_not_found', `the quoted text is not in the lines read from ${named}: "${cut(plain, 80)}"`);
  }
  if (type === 'commit') {
    const sha = String(c.sha ?? '').toLowerCase().slice(0, 7);
    const commit = seen.commits.get(sha);
    if (!/^[0-9a-f]{7}$/.test(sha) || !commit) return no('commit_not_retrieved', `commit ${cut(c.sha, 12) || '(none)'} was never retrieved`);
    if (path && !evidence.commitTouches(sha, path)) return no('commit_did_not_change', `commit ${sha} did not change ${cut(named, 100)}`);
    const quote = squash(c.quote);
    const found = !quote || squash(commit.subject).includes(quote);
    // The model was sent the subject inside JSON, so it may come back with its escapes, as a file quote may.
    const fromJson = squash(unescaped(String(c.quote ?? '')));
    if (!found && !(fromJson && squash(commit.subject).includes(fromJson))) return no('commit_subject', `that is not the subject of commit ${sha}, which is "${cut(commit.subject, 60)}". A commit citation quotes the subject; to quote what a file says, use a "file" citation with its path`);
    return { ok: true, escaped: !found, citation: { type: 'commit', sha, subject: commit.subject, ...(path ? { path } : {}) } };
  }
  return no('unknown_citation_type', c.type ? `unknown citation type: ${cut(c.type, 20)}` : 'a citation has no type and nothing to tell it by');
}

// Writers tend to quote the first line of a comment and stop, so the quote shows less than the file does. A sentence that
// runs on is finished from the file, using only lines that were also shown to the agent. Code is handled by codeUnder.
const MARKER = /^\s*(#+|\/\/+!?|\/\*+|\*(?!\/)|--(?=\s))\s?/;
const CODE = /[;{}=]|\)\s*:?\s*$|^(def|class|if|elif|else|for|while|return|import|from|const|let|var|function|public|private|try|except|raise|with)\b/;
// The space before a closing mark belongs with the mark: two runs of spaces side by side, with the mark optional
// between them, took minutes on a long line.
const ENDED = /[.!?:]["'`)\]}]*(?:\s*(?:\*\/|-->|"{3}|'{3}))?\s*$/;
const DOCUMENT = /\.(md|markdown|rst|txt|adoc)$/i;
const LONGEST = 320;

/** A line as a piece of a comment or of prose: { kind, text }, or null for anything else. */
function words(line, path) {
  const marked = MARKER.exec(line);
  if (marked) {
    const mark = marked[1].startsWith('//') ? '//' : /^(\/\*|\*)/.test(marked[1]) ? '*' : marked[1][0];
    return { kind: mark, text: line.slice(marked[0].length).trim() };
  }
  const text = line.trim().replace(/^[rbu]?("{3}|'{3})\s*/i, '').replace(/\s*("{3}|'{3})$/, '');
  if (!text) return null;
  const prose = DOCUMENT.test(path) ? !/^([-*+|>#`=~]|\d+\.|\.\. )/.test(text) : !CODE.test(text);
  return prose ? { kind: line.length - line.trimStart().length, text } : null;
}

/** Lines `from` to `to` hold the quote. -> { from, quote } if a cut sentence could be completed, else null. */
export function completeSentence(lines, shown, from, to, path) {
  const at = n => (shown.has(n) && lines[n - 1] !== undefined ? words(lines[n - 1].slice(0, LINE_CHARS), path) : null);
  const first = at(from);
  const last = at(to);
  if (!first || !last) return null;
  // A lone few words in code is as likely a statement as a sentence.
  if (typeof first.kind === 'number' && !DOCUMENT.test(path) && first.text.split(/\s+/).length < 4) return null;
  const join = (a, b) => squash(Array.from({ length: b - a + 1 }, (_, i) => (i ? at(a + i).text : lines[a - 1])).join(' '));
  let start = from;
  let end = to;
  while (start > from - 2 && /^[a-z]/.test(at(start).text)) {
    const before = at(start - 1);
    if (!before?.text || before.kind !== first.kind || ENDED.test(before.text) || join(start - 1, end).length > LONGEST) break;
    start--;
  }
  while (end < to + 3 && !ENDED.test(lines[end - 1].trim())) {
    const next = at(end + 1);
    if (!next?.text || next.kind !== last.kind || join(start, end + 1).length > LONGEST) break;
    end++;
  }
  return start === from && end === to ? null : { from: start, quote: join(start, end) };
}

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
  return end > to ? { from, quote: upTo(end) } : null;
}

// A quote without the comment mark it begins with, which a completed sentence has lost in the middle.
const unmarked = q => (q.replace(MARKER, '').length >= MIN_QUOTE ? q.replace(MARKER, '') : q);
// Printing b after a would print the same thing again: the same commit or record, or words a quote from there already holds.
const holds = (a, b) => a.type === b.type && (a.type === 'commit' ? a.sha === b.sha
  : a.type === 'authorship' ? a.path === b.path && a.contributor === b.contributor
    : a.path === b.path && a.line <= b.line && b.line - a.line <= QUOTE_LINES + UNDER.lines && a.quote.includes(unmarked(b.quote)));

export const onceEach = citations => citations.filter((c, i) => !citations.some((o, j) => i !== j && holds(o, c) && (!holds(c, o) || j < i)));

/**
 * The citations of one item as they are printed. A quoted definition or condition takes the code under it: up to the next
 * line the item quotes, and not at all if another of its quotes already covers where it begins.
 * found: [{ citation, from, to, grow(stop) }]; from, to and grow are for quotes of files.
 */
export function finishCitations(found) {
  return onceEach(found.map(m => {
    if (!m.grow) return m.citation;
    const others = found.filter(o => o !== m && o.citation.type === 'file' && o.citation.path === m.citation.path);
    if (others.some(o => o.from <= m.from && m.from <= o.to && (o.from < m.from || o.to > m.to))) return m.citation;
    const whole = m.grow(Math.min(Infinity, ...others.filter(o => o.from > m.to).map(o => o.from)));
    return whole ? { ...m.citation, quote: whole.quote } : m.citation;
  }));
}

/**
 * The same quote under two claims of one brief reads as padding (one commit subject stood under seven). A later item drops
 * what is already printed above it, and keeps it only when it has nothing else to stand on.
 */
export function printedOnce(brief) {
  const printed = [];
  const again = c => printed.some(p => (c.type !== 'file' || p.line === c.line) && (holds(p, c) || holds(c, p)));
  const once = item => {
    const fresh = item.citations.filter(c => !again(c));
    printed.push(...item.citations);
    return fresh.length && fresh.length < item.citations.length ? { ...item, citations: fresh } : item;
  };
  const out = { ...brief };
  for (const s of SECTIONS) out[s] = (brief[s] || []).map(once);
  return out;
}

// The tools speak of the files a person alone is an author of, and others have changed many of them. The writer turns that
// into "solely authored", which reads as a contradiction beside "Contributor 3 changed 31 of them". Only the phrase is
// reworded, and only where it is about a contributor.
const WHO = '(Contributor \\d+|the (?:departing|leaving) contributor)';
const ALONE = [
  [new RegExp(`\\b(?:that (?:were|are) )?(?:originally )?(?:(?:solely|only|exclusively) (?:authored|written)|(?:authored|written) (?:solely|only|exclusively)) by ${WHO}`, 'gi'), 'where $1 is the main author'],
  [new RegExp(`\\bfiles only ${WHO} (?:wrote|authored)\\b`, 'gi'), 'files where $1 is the main author'],
  [new RegExp(`\\b${WHO} (is|was) the (?:sole|only) author\\b`, 'gi'), '$1 $2 the main author'],
  [/\b(?:solely|sole)[- ]authored (?=files?\b)/gi, ''],
];
export const mainAuthor = text => ALONE.reduce((t, [phrase, plain]) => t.replace(phrase, plain), String(text));

const unknownPeople = (text, evidence) => (String(text).match(/Contributor \d+/g) || []).filter(l => !evidence.labelToIndex.has(l));

/**
 * brief (as the model filed it) -> { brief: only what holds up, rejected: [{ section, text, reasons }], counts }.
 * A claim stands only if it has at least one citation and every one of its citations holds.
 */
export async function checkBrief(raw, evidence, seen, { leaving }) {
  // A sentence of the model's or the program's, as it may be shown.
  const said = v => mainAuthor(evidence.scrub(v, { prose: true }));
  const brief = { summary: cut(said(raw?.summary ?? ''), 700), at_risk: [], how_it_works: [], questions: [], successor: null };
  const rejected = [];
  const counts = { claims: 0, citations: 0, citationsFailed: 0, renamedFields: 0, escapedQuotes: 0, inferredNames: 0 };

  const judge = async (section, text, cites, extra = [], field = 'claim') => {
    counts.claims++;
    const why = [...extra]; // [kind, sentence]
    const good = [];
    if (!squash(text)) why.push(['no_text', `there is no text: put one sentence in the "${field}" field`]);
    if (!Array.isArray(cites) || !cites.length) why.push(['no_citation', 'it cites nothing']);
    for (let c of Array.isArray(cites) ? cites.slice(0, MAX_CITATIONS) : []) {
      // A quoted line labelled "authorship" is a file citation with the wrong label: check the quote, which is stricter.
      if (section !== 'successor' && c?.type === 'authorship' && c.quote && c.path) c = { ...c, type: 'file' };
      counts.citations++;
      const r = await checkCitation(c, evidence, seen);
      if (r.ok) { good.push(r); if (r.escaped) counts.escapedQuotes++; } else { counts.citationsFailed++; why.push([r.kind, said(r.reason)]); }
    }
    // Who wrote a file says nothing about what is in it. Only the successor can rest on authorship alone.
    if (section !== 'successor' && good.length && good.every(r => r.citation.type === 'authorship')) why.push(['history_only', 'authorship shows who wrote a file, not what is in it: cite a line or a commit']);
    const ghosts = unknownPeople(text, evidence);
    if (ghosts.length) why.push(['no_such_contributor', `names a contributor that does not exist: ${ghosts[0]}`]);
    if (why.length) { rejected.push({ section, text: cut(said(text), 400), reasons: why.map(w => w[1]), kinds: why.map(w => w[0]) }); return null; }
    return finishCitations(good);
  };

  for (const section of SECTIONS) {
    for (const item of (Array.isArray(raw?.[section]) ? raw[section] : []).slice(0, 8)) {
      const field = section === 'questions' ? 'question' : 'claim';
      const from = sentence(item, field, section === 'questions' ? 'claim' : 'question', 'text');
      if (from && from !== field) counts.renamedFields++;
      const text = from ? item[from] : '';
      if (!text && !item?.citations?.length) continue; // an empty entry is not a claim
      const cites = await judge(section, text, item?.citations, [], field);
      if (!cites) continue;
      const clean = { citations: cites, [section === 'questions' ? 'question' : 'claim']: cut(said(text), 500) };
      if (section === 'questions' && item.why) clean.why = cut(said(item.why), 300);
      brief[section].push(clean);
    }
  }

  const s = raw?.successor;
  if (s) {
    const label = s.contributor && s.contributor !== 'none' ? String(s.contributor) : null;
    const who = label ? evidence.labelToIndex.get(label) : undefined;
    const extra = [];
    if (label && who === undefined) extra.push(['no_such_contributor', `no such contributor: ${cut(label, 40)}`]);
    else if (label && who === leaving) extra.push(['successor_leaving', 'the suggested successor is the person who is leaving']);
    else if (label && evidence.person(who).inactive) extra.push(['successor_inactive', `${label} is inactive (no commit for a year), so cannot take over`]);
    if (label && who !== undefined && !(Array.isArray(s.citations) ? s.citations.slice(0, MAX_CITATIONS) : []).some(c => c?.path && evidence.isAuthorOrToucher(evidence.real(c.path), who))) {
      extra.push(['successor_unshown', `none of the cited files shows that ${label} has worked on them`]);
    }
    if (label) {
      // "Contributor 3 should take over; they changed this file" often omits the name in the citation. It is the successor's.
      const filed = (Array.isArray(s.citations) ? s.citations : []).map(c => {
        if (!c || c.contributor || !c.path || c.quote || c.sha || (c.type && c.type !== 'authorship')) return c;
        counts.inferredNames++;
        return { ...c, type: 'authorship', contributor: label };
      });
      const cites = await judge('successor', s.reason, filed, extra);
      if (cites) brief.successor = { contributor: label, reason: cut(said(s.reason), 500), citations: cites };
    } else brief.successor = { contributor: null, reason: cut(said(s.reason), 500), citations: [] };
  }

  counts.accepted = counts.claims - rejected.length;
  counts.rejected = rejected.length;
  return { brief: printedOnce(brief), rejected, counts };
}
