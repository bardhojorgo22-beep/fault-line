// The successor's first week, built by the program from the ranking (scan/holdings.js: git history and imports) and the
// brief that passed the checks. It makes no claim of its own: what the model wrote keeps its citations, and the
// program's own questions are marked as such. No DOM here, so that the plan can be tested by hand.
import { RISK } from '../../scan/holdings.js';
import { KIND_WEIGHT } from '../../scan/repograph.js';

export const READ = 6; // files to read in the first week
export const PER_DAY = 2;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const STANDARD = [
  path => `What would you check before changing \`${path}\`?`,
  path => `What did you try in \`${path}\` that did not work?`,
  path => `What usually goes wrong when \`${path}\` changes?`,
];

/** The program's own question about a file, for when nobody has written a better one. */
export const standardQuestion = path => STANDARD[0](path);

const times = n => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const files = n => `${n} ${n === 1 ? 'file' : 'files'}`;

/** Why a file stands where it does, in plain words: who else knows it, what leans on it, how busy it is. */
export function whyRanked(f) {
  const known = !f.others ? 'nobody else has ever changed it'
    : !f.second ? `${f.others} ${f.others === 1 ? 'other person has' : 'other people have'} changed it, none still active`
      : f.second.changes <= RISK.barelyMax ? `no other active person has changed it more than ${times(f.second.changes)}`
        : `${f.second.contributor} has also changed it ${times(f.second.changes)}`;
  const kind = { test: 'a test file', docs: 'documentation', config: 'configuration', example: 'an example or benchmark' }[f.kind];
  return [
    known,
    f.importedBy ? `${files(f.importedBy)} ${f.importedBy === 1 ? 'imports' : 'import'} it` : null,
    f.changesYear ? `changed ${times(f.changesYear)} in the last year` : 'not changed in the last year',
    kind ? `${kind}, so it counts for less` : null,
  ].filter(Boolean);
}

export const METHOD = `Points for each file: ${RISK.perImporter} for every file that imports it (up to ${RISK.importersMax} of them), 1 for every change in the last year (up to ${RISK.changesMax}), and ${RISK.nobodyElse} if nobody else has ever changed it, or ${RISK.barely} if nobody else still active has changed it more than ${times(RISK.barelyMax)}. Tests count ${KIND_WEIGHT.test} of that, configuration ${KIND_WEIGHT.config}, documentation, examples and benchmarks ${KIND_WEIGHT.docs}. “Holds alone” means they are its only author by the degree-of-authorship model. A renamed file starts a new history, and imports are found by pattern, so some are missed.`;

const cited = x => (x.citations || []).filter(c => c.type === 'file').map(c => c.path);

/** null when the run carries no ranking. */
export function week(run) {
  const ranked = run.holdings?.files || [];
  const list = ranked.filter(f => f.rank <= READ);
  if (!list.length) return null;
  const claims = ['at_risk', 'how_it_works'].flatMap(section => (run.brief[section] || []).map(c => ({ ...c, section })));
  const questions = run.brief.questions || [];
  const spoken = new Set([...claims, ...questions].flatMap(cited));

  const days = [];
  for (let k = 0; k < list.length; k += PER_DAY) {
    days.push({ day: DAYS[days.length], files: list.slice(k, k + PER_DAY).map(f => ({ ...f, inBrief: spoken.has(f.path) })), claims: [], asks: [] });
  }
  const dayOf = x => days.find(d => cited(x).some(p => d.files.some(f => f.path === p)));
  const rest = []; // claims about files further down the ranking, or backed by commits alone
  for (const c of claims) (dayOf(c)?.claims || rest).push(c);
  // What only the leaver knows is asked early: a question about none of these files goes to the first day.
  for (const q of questions) (dayOf(q) || days[0]).asks.push(q);
  days.forEach((d, i) => { if (!d.asks.length) d.asks.push({ standard: true, question: STANDARD[i % STANDARD.length](d.files[0].path) }); });

  return { days, rest, change: { day: DAYS[days.length], ...smallChange(claims, list) }, wrap: { day: DAYS[days.length + 1] } };
}

/**
 * The one small real change: pin down a claim that passed the checks, in the highest file on the list. A risk shown in
 * full by its quotes comes first. With no claim about these files, it is a small change of the reader's own.
 */
function smallChange(claims, list) {
  const rankOf = c => Math.min(...cited(c).map(p => list.find(f => f.path === p)?.rank ?? Infinity), Infinity);
  const tiers = [c => c.section === 'at_risk' && c.support === 'shown', c => c.support === 'shown', c => c.section === 'at_risk', () => true];
  for (const tier of tiers) {
    const [best] = claims.filter(c => tier(c) && rankOf(c) < Infinity).sort((a, b) => rankOf(a) - rankOf(b));
    if (best) return { claim: best, path: list.find(f => f.rank === rankOf(best)).path };
  }
  return { claim: null, path: (list.find(f => f.kind === 'code') || list[0]).path };
}

/** CODEOWNERS can hold neither these characters nor a line break in a path; a space is written with a backslash. */
export const ownerPath = path => (/[\r\n[\]!#*?\\]/.test(path) ? null : `/${path.replace(/ /g, '\\ ')}`);
