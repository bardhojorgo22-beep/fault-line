// Why claims were refused, by cause, and what became of each cause: from two replays of the filings in our traces
// (eval/replay-filings.mjs --out) and the filings themselves. No model.
//
//   node eval/causes.mjs before.json after.json
import { readFileSync } from 'node:fs';
import { RESULTS } from './lib.mjs';

const [before, after] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')));
const squash = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const words = s => new Set(squash(s).toLowerCase().match(/[a-z0-9_]{3,}/g) || []);
const alike = (a, b) => { const x = words(a); const y = words(b); const both = [...x].filter(w => y.has(w)).length; return both / (x.size + y.size - both || 1) >= 0.6; };

const CAUSES = {
  names: 'Field names the model got wrong', cut: 'A line our own tool had cut short', successor: 'The successor’s evidence does not hold',
  comment: 'A comment quoted without its marks, or with others', short: 'A quote of a few characters', label: 'A line of a file filed as a commit', altered: 'Words that are not in the lines it had read', long: 'A quote longer than twelve lines', other: 'Something else',
};
// Quotes of more than twelve lines, which version 40 could not match whatever they said: trace -> their first characters.
const long = new Map();
const quotesIn = v => (Array.isArray(v) ? v.flatMap(quotesIn) : v && typeof v === 'object' ? [...(typeof v.quote === 'string' ? [v.quote] : []), ...Object.values(v).flatMap(quotesIn)] : []);
for (const f of readFileSync(`${RESULTS}traces/filings-24dec.jsonl`, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))) long.set(f.t, [...(long.get(f.t) || []), ...quotesIn(f.args).filter(q => q.split('\n').filter(l => l.trim()).length > 12).map(q => squash(q).slice(0, 40))]);
function causeOf(r, trace) {
  const k = r.kinds;
  if (k.some(x => ['no_text', 'no_citation'].includes(x)) || r.reasons.some(x => /has no type|commit \(none\)/.test(x))) return 'names';
  if (r.section === 'successor') return 'successor';
  if (k.some(x => ['commit_subject', 'commit_did_not_change'].includes(x))) return 'label';
  if (k.includes('quote_too_short')) return 'short';
  if (long.get(trace)?.some(q => r.reasons.some(x => x.includes(q)))) return 'long';
  if (k.includes('quote_not_found')) return r.cut ? 'cut' : null; // comment or altered: told apart by what the new check says
  return 'other';
}
const table = Object.fromEntries(Object.keys(CAUSES).map(k => [k, { refused: 0, fixed: 0, byProgram: 0, still: 0, runs: new Set() }]));
let unseen = 0; const unseenRuns = new Set(); let unseenKept = 0;
const newly = [];
before.forEach((b, i) => {
  const a = after[i];
  if (a.t !== b.t || a.nth !== b.nth) throw new Error('the two replays do not line up');
  const refusedNow = [...a.rejected];
  for (const r of b.rejected) {
    const blank = !squash(r.text);
    const at = refusedNow.findIndex(x => (x.section === r.section && (r.section === 'successor' || (!blank && alike(x.text, r.text)))));
    const still = at >= 0 ? refusedNow.splice(at, 1)[0] : null;
    const cause = causeOf(r, b.t) ?? (still ? 'altered' : 'comment');
    const row = table[cause];
    row.refused++; row.runs.add(b.t);
    if (!still) { row.fixed++; newly.push({ t: b.t, repo: b.repo, cause, text: r.text, reason: r.reasons[0] }); } else if (a.kept.some(k => k.section === 'successor') && r.section === 'successor') row.byProgram++; else row.still++;
  }
  if (a.claims > b.claims) { unseen += a.claims - b.claims; unseenRuns.add(b.t); unseenKept += (a.claims - b.claims) - refusedNow.length; }
});
const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
console.log(`Filings replayed: ${before.length}. Claims the check saw: ${sum(before, 'claims')} -> ${sum(after, 'claims')}. Refused: ${sum(before, 'refused')} -> ${sum(after, 'refused')}.`);
console.log(`Never seen before: ${unseen} claims in ${unseenRuns.size} runs; ${unseenKept} of them pass, ${unseen - unseenKept} are refused.\n`);
console.log('| Cause | Refused | In runs | Now pass | Person kept on the program’s count | Still refused |\n|---|---:|---:|---:|---:|---:|');
for (const [k, r] of Object.entries(table).sort((x, y) => y[1].refused - x[1].refused)) console.log(`| ${CAUSES[k]} | ${r.refused} | ${r.runs.size} | ${r.fixed} | ${r.byProgram} | ${r.still} |`);
console.log('\nPass now and were refused before:');
for (const n of newly) console.log(`- ${n.t} ${n.repo} (${CAUSES[n.cause]}): ${n.text.slice(0, 130) || '[no text was read]'}`);
