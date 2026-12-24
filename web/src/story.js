// What one run came to, beside its trace: the score, a doubt left in the code, and a claim that did not survive. The
// picking is done without the DOM, so that it can be tested by hand; every line shown comes from the run itself.
import { h, num, plural } from './dom.js';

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
export const firstDoubt = run => run.doubts?.items?.[0] || null;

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

/** The score, in words: [big, rest] pairs. */
export function score(run) {
  const last = run.checks.at(-1);
  const kept = run.tally?.kept ?? last.accepted;
  const blank = (run.rejected?.length || 0) - refused(run).length;
  const all = run.tally ? run.tally.kept + run.tally.thrownOut - blank : last.claims;
  const support = last.support;
  const shown = run.tally?.shown ?? support?.shown ?? 0;
  const partly = run.tally?.partly ?? support?.partly ?? 0;
  const back = sentBack(run);
  return {
    kept: [`${kept} of ${all}`, support ? 'claims and questions in the brief passed both checks' : 'claims in the brief backed by git'],
    detail: [
      !support ? null : shown || !partly ? `The second reader found ${plural(shown, 'claim')} shown in full by their quotes${partly ? ` and ${num(partly)} in part` : ''}.`
        : `The second reader found no claim shown in full by its quotes: ${plural(partly, 'claim is', 'claims are')} shown in part.`,
      back ? `${plural(back, 'claim was', 'claims were')} sent back for the agent to correct.` : null,
    ].filter(Boolean).join(' '),
  };
}

/** A path and line that wraps after a folder or before the number, not inside a name. */
export const breakable = text => String(text).split(/(?<=\/)|(?=:\d+$)/).flatMap((part, i) => (i ? [h('wbr'), part] : [part]));
