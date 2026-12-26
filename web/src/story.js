// What one run came to, beside its trace: the score, a doubt left in the code, and a claim that did not survive. The
// picking is done without the DOM, so that it can be tested by hand; every line shown comes from the run itself.
import { h, num, plural } from './dom.js';
import { inPlainWords } from './projects.js';

/** A reason as a reader needs it: what was wrong, not how the agent was told to repair it. */
export const forReader = reason => String(reason)
  .replace(/^(at_risk|how_it_works|questions|successor): /, '')
  .replace(/a second reader says the quoted text does not show this \((.*?)\)\. Quote the line that does it.*$/s, (_, why) => `Second reader: ${why.replace(/\.$/, '')}.`)
  .replace(/\. A commit citation quotes the subject;.*$/s, '.');

const readerWords = reason => /a second reader says the quoted text does not show this \((.*?)\)\. Quote the line/s.exec(reason)?.[1];

const words = t => new Set(String(t).toLowerCase().match(/[a-z0-9_]{3,}/g) || []);
const alike = (a, b) => { const x = words(a); const y = words(b); const both = [...x].filter(w => y.has(w)).length; return both / (x.size + y.size - both || 1) >= 0.6; };

/** What the checks threw out that had words in it. An entry the model filed with no sentence is not a claim. */
export const refused = turn => (turn?.rejected || []).filter(r => String(r.text || '').trim());

/** The reason the check gives for such an entry. */
export const isBlank = reason => /(^|: )there is no text:/.test(reason);

/** How many claims one filing lost to the two checks. */
export const lostAt = check => check.rejected + (check.support?.notShown || 0) - (check.reasons || []).filter(isBlank).length;

/**
 * The quote a thrown-out claim rested on, to be shown beside it: from the citations kept with it, else from the program's
 * reason, which names a quote it could not find. -> { quote, path, line, missing } or null. Nothing is made up: a run
 * that recorded neither gets null.
 */
export function quotedBy(rejected) {
  const cite = (rejected?.citations || []).find(c => c.type === 'file' && c.quote);
  if (cite) return { quote: cite.quote, path: cite.path, line: cite.line ?? null, missing: false };
  for (const reason of rejected?.reasons || []) {
    const m = /the quoted text is not in the lines read from (.+?): "(.*)"$/s.exec(reason);
    if (m) return { quote: m[2], path: m[1], line: null, missing: true };
  }
  return null;
}

/**
 * The one refusal to show first: the second reader's, in the brief or else in a follow-up turn of the same
 * conversation; failing that, the program's. -> { text, why, by: 'reader' | 'check', turn, quoted } or null.
 */
export function struck(run) {
  const kept = [...run.brief.at_risk, ...run.brief.how_it_works];
  // A claim whose near twin the brief keeps as shown is not featured: side by side the two read as a coin flip.
  for (const turn of [null, ...(run.follows || [])]) {
    for (const r of (turn || run).rejected || []) {
      const why = r.reasons.map(readerWords).find(Boolean);
      if (!r.text || r.by !== 'second reader' || !why || kept.some(c => c.support === 'shown' && alike(c.claim, r.text))) continue;
      return { text: r.text, why, by: 'reader', turn, quoted: quotedBy(r) };
    }
  }
  const r = (run.rejected || []).find(x => x.text && x.by !== 'second reader');
  return r ? { text: r.text, why: r.reasons.map(forReader).join(' '), by: 'check', turn: null, quoted: quotedBy(r) } : null;
}

/** How many claims the checks sent back on the way to this brief, whether or not a correction was accepted. */
export function sentBack(run) {
  const first = run.checks?.[0];
  return run.checks?.length > 1 && first ? lostAt(first) : 0;
}

/** The doubt to show first: the search lists plain admissions first and TODOs last. */
/** The question a run opens with: one that has a sentence in plain words, if there is one, else the first of the list. */
export const firstDoubt = run => { const items = run.doubts?.items || []; return items.find(d => inPlainWords(d.quote)) || items[0] || null; };

const ADMITS = [/understand|not sure|unsure|no idea|don['’]t know|do not know|for some reason/i, /never|why\b|XXX|HACK|FIXME|TODO|work ?around|temporar|not implemented|don['’]t|not clear/i];

/** The sentence of a quote that admits the doubt -> [before, it, after], so that it can be marked. */
export function keySentence(quote) {
  const parts = String(quote).split(/(?<=[.!?])(\s+)/);
  for (const pattern of ADMITS) {
    const at = parts.findIndex((p, i) => i % 2 === 0 && pattern.test(p));
    if (at >= 0) return [parts.slice(0, at).join(''), parts[at], parts.slice(at + 1).join('')];
  }
  return ['', String(quote), ''];
}

/**
 * Who did the second reading. A writer that runs out of quota mid-run can end up reading its own claims, so counting the
 * models used is not enough. Runs recorded before this was noted can only say that there was a second reading.
 */
export function secondReading(run) {
  const known = run.checks.filter(c => c.support && 'sameModel' in c.support).map(c => c.support.sameModel);
  if (!known.length) return run.models.length === 1 ? 'same' : 'unknown';
  return known.every(Boolean) ? 'same' : known.some(Boolean) ? 'partly' : 'other';
}
const READ = { other: 'A second AI read', partly: 'A second reading, partly by the same AI, took in', same: 'The same AI read again', unknown: 'A second reading took in' };

/**
 * The score, in words. A "point" is a claim, a question or the suggested successor: the program looked up the quotes of
 * every one. The second reading takes in the claims alone, so it is counted apart, from the verdict each claim carries.
 * -> { kept: [big, rest], read: about the second reading, or null, back: about what was sent back, or null }
 */
export function score(run) {
  const last = run.checks.at(-1);
  const kept = run.tally?.kept ?? last.accepted;
  const blank = (run.rejected?.length || 0) - refused(run).length;
  const all = run.tally ? run.tally.kept + run.tally.thrownOut - blank : last.claims;
  const read = [...(run.brief?.at_risk || []), ...(run.brief?.how_it_works || [])].filter(c => c.support);
  const shown = read.filter(c => c.support === 'shown').length;
  const partly = read.length - shown;
  const back = sentBack(run);
  const verdicts = read.length === 1 ? `shown ${shown ? 'in full' : 'in part'} by its quotes`
    : !partly ? 'all shown in full by their quotes'
      : !shown ? 'all shown only in part by their quotes'
        : `${num(shown)} shown in full by their quotes, ${num(partly)} in part`;
  return {
    kept: [`${kept} of ${all}`, `${all === 1 ? 'point is' : 'points are'} backed by the project’s own history`],
    read: read.length ? `${READ[secondReading(run)]} the ${plural(read.length, 'claim')} among them: ${verdicts}.` : null,
    back: back ? `${plural(back, 'point was', 'points were')} sent back for the AI to correct.` : null,
  };
}

/** A path and line that wraps after a folder or before the number, not inside a name. */
export const breakable = text => String(text).split(/(?<=\/)|(?=:\d+$)/).flatMap((part, i) => (i ? [h('wbr'), part] : [part]));
