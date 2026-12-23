// The verification step. Plain code, no model: every citation in a brief must point at something that exists in the
// repository AND was shown to the agent, and a quote must appear word for word. It checks that the evidence is real,
// not that the conclusion follows from it.

import { LINE_CHARS } from './evidence.js';

export const SECTIONS = ['at_risk', 'how_it_works', 'questions'];
const MIN_QUOTE = 8;
const QUOTE_LINES = 12; // a quote may run over this many consecutive lines
const MAX_CITATIONS = 6; // per claim: any further one is neither checked nor shown
const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/** The first of these fields that holds a sentence. Models sometimes file a question as a "claim". */
const sentence = (item, ...fields) => fields.find(f => typeof item?.[f] === 'string' && item[f].trim()) || null;
// Code split over several lines is often quoted on one, so spacing and a trailing comma just inside brackets do not count.
const compact = s => squash(s).replace(/([([{]) /g, '$1').replace(/,? ?([)\]}])/g, '$1');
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
    for (const n of [...shown].sort((a, b) => a - b)) {
      for (let k = n; k < n + QUOTE_LINES && shown.has(k); k++) {
        const found = [plain, fromJson].find(q => q && span(n, k).includes(compact(q)));
        if (!found) continue;
        // The search window opened on line n; the quote begins on the last line from which it can still be read whole.
        let line = n;
        while (line < k && span(line + 1, k).includes(compact(found))) line++;
        const whole = completeSentence(lines, shown, line, k, path);
        return { ok: true, escaped: found !== plain, citation: { type: 'file', path, quote: whole?.quote ?? cut(found, 200), line: whole?.from ?? line } };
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
// runs on is finished from the file, using only lines that were also shown to the agent. Code is never extended.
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

const unknownPeople = (text, evidence) => (String(text).match(/Contributor \d+/g) || []).filter(l => !evidence.labelToIndex.has(l));

/**
 * brief (as the model filed it) -> { brief: only what holds up, rejected: [{ section, text, reasons }], counts }.
 * A claim stands only if it has at least one citation and every one of its citations holds.
 */
export async function checkBrief(raw, evidence, seen, { leaving }) {
  const said = v => evidence.scrub(v, { prose: true }); // a sentence of the model's or the program's, as it may be shown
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
      if (r.ok) { good.push(r.citation); if (r.escaped) counts.escapedQuotes++; } else { counts.citationsFailed++; why.push([r.kind, said(r.reason)]); }
    }
    // Who wrote a file says nothing about what is in it. Only the successor can rest on authorship alone.
    if (section !== 'successor' && good.length && good.every(c => c.type === 'authorship')) why.push(['history_only', 'authorship shows who wrote a file, not what is in it: cite a line or a commit']);
    const ghosts = unknownPeople(text, evidence);
    if (ghosts.length) why.push(['no_such_contributor', `names a contributor that does not exist: ${ghosts[0]}`]);
    if (why.length) { rejected.push({ section, text: cut(said(text), 400), reasons: why.map(w => w[1]), kinds: why.map(w => w[0]) }); return null; }
    return good;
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
  return { brief, rejected, counts };
}
