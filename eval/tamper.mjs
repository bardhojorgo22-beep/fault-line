// Can something false pass? Every citation the check accepted in a replay is altered in several ways and checked again:
// each altered one must be refused, and the true one must pass. No model.
//
//   node eval/tamper.mjs replay.json commits.json
import { readFileSync } from 'node:fs';
import { analyzeRepo } from '../scan/analyze.js';
import { makeEvidence } from '../api/_lib/agent/evidence.js';
import { checkBrief } from '../api/_lib/agent/check.js';

const [replay, runsAt] = process.argv.slice(2); // the replay's --out file, and { traceId start: commit } as JSON
const rows = JSON.parse(readFileSync(replay, 'utf8'));
const commits = JSON.parse(readFileSync(runsAt, 'utf8'));
const flat = s => String(s).replace(/\s+/g, ' ').trim();
// The words of a printed quote, without the marks that printing adds ("…", "/* …"): with one of those in it, a quote would
// be refused for that alone.
const wordsOf = quote => String(quote).replace(/^\S+(?: 0| <<)? …\n/, '').split('…').map(flat).sort((a, b) => b.length - a.length)[0];
const swap = w => (w.length > 1 ? w.slice(0, -1) + (w.at(-1) === 'x' ? 'q' : 'x') : 'zz');
const WAYS = {
  'one word changed': q => { const w = q.split(' '); const i = w.reduce((best, x, j) => (x.replace(/\W/g, '').length > w[best].replace(/\W/g, '').length ? j : best), 0); w[i] = w[i].replace(/[A-Za-z0-9]+/, swap); return w.join(' '); },
  'one word left out': q => { const w = q.split(' '); return w.length < 4 ? null : w.filter((_, i) => i !== Math.floor(w.length / 2)).join(' '); },
  'two words exchanged': q => { const w = q.split(' '); const i = w.findIndex((x, j) => j && j < w.length - 2 && x !== w[j + 1]); if (i < 1) return null; [w[i], w[i + 1]] = [w[i + 1], w[i]]; return w.join(' '); },
  'a word added': q => { const w = q.split(' '); return w.length < 3 ? null : [...w.slice(0, 2), 'never', ...w.slice(2)].join(' '); },
  'a number changed': q => (/\d/.test(q) ? q.replace(/\d/, d => String((Number(d) + 1) % 10)) : null),
};
// GitHub drops a connection now and then.
async function patiently(work) {
  for (let n = 1; ; n++) {
    try { return await work(); } catch (e) { if (n === 4 || e.code !== 'network') throw e; await new Promise(r => setTimeout(r, n * 4000)); }
  }
}
const scans = new Map(); const count = {}; const slipped = [];
let tried = 0; let controls = 0; let unfit = 0;
for (const r of rows) {
  const key = `${r.repo}@${commits[r.t]}`;
  if (!scans.has(key)) {
    const [owner, repo] = r.repo.split('/'); let inside = null;
    const result = await patiently(() => analyzeRepo({ owner, repo }, { at: commits[r.t], maxBytes: 60e6, inspect: x => { inside = x; } }));
    scans.set(key, makeEvidence({ ref: { owner, repo }, result, ...inside }));
  }
  const evidence = scans.get(key);
  console.error(`${r.t} ${r.repo}: ${tried} altered so far, ${slipped.length} accepted`);
  for (const claim of r.kept.filter(k => k.section !== 'successor')) for (const c of claim.citations.filter(x => x.type === 'file')) {
    const text = await evidence.text(c.path);
    const whole = flat(text);
    const seen = evidence.newSeen();
    const around = Math.max(1, (c.line || 1) - 200); // the 400 lines around the quote were shown: more than an agent reads there
    seen.files.set(c.path, new Set(text.split('\n').map((_, i) => i + 1).slice(around - 1, around + 399)));
    // First the true words, unaltered: unless they pass, refusing an altered copy shows nothing.
    const real = wordsOf(c.quote);
    const control = await checkBrief({ how_it_works: [{ claim: 'x', citations: [{ type: 'file', path: evidence.shown(c.path), quote: real }] }] }, evidence, seen, { leaving: 0 });
    if (!control.counts.accepted) { unfit++; continue; }
    controls++;
    for (const [way, alter] of Object.entries(WAYS)) {
      const quote = alter(real);
      if (!quote || quote === real || whole.includes(quote)) continue; // the altered words are truly in the file
      tried++; count[way] = (count[way] || 0) + 1;
      const out = await checkBrief({ how_it_works: [{ claim: 'x', citations: [{ type: 'file', path: evidence.shown(c.path), quote }] }] }, evidence, seen, { leaving: 0 });
      if (out.counts.accepted) slipped.push({ way, path: c.path, quote });
    }
    // The same true words, as evidence about a commit that nobody was shown.
    tried++; count['a commit never shown'] = (count['a commit never shown'] || 0) + 1;
    const bogus = await checkBrief({ how_it_works: [{ claim: 'x', citations: [{ type: 'commit', sha: 'deadbee', path: evidence.shown(c.path), quote: real }] }] }, evidence, seen, { leaving: 0 });
    if (bogus.counts.accepted) slipped.push({ way: 'a commit never shown', path: c.path, quote: c.quote });
    // The same words, said to come from another file.
    const other = rows.filter(x => x.repo === r.repo).flatMap(x => x.kept.flatMap(k => k.citations)).find(x => x.type === 'file' && x.path !== c.path);
    if (other) {
      const elsewhere = await evidence.text(other.path);
      if (!flat(elsewhere).includes(real)) {
        tried++; count['another file named'] = (count['another file named'] || 0) + 1;
        const s = evidence.newSeen(); s.files.set(other.path, new Set(elsewhere.split('\n').map((_, i) => i + 1).slice(0, 400)));
        const out = await checkBrief({ how_it_works: [{ claim: 'x', citations: [{ type: 'file', path: evidence.shown(other.path), quote: real }] }] }, evidence, s, { leaving: 0 });
        if (out.counts.accepted) slipped.push({ way: 'another file named', path: other.path, quote: c.quote });
      }
    }
  }
}
console.log(`${controls} true quotes passed; ${unfit} did not pass on their own and were left out`);
console.log(`${tried} altered quotes checked, ${slipped.length} accepted`);
console.log(count);
for (const s of slipped.slice(0, 40)) console.log(JSON.stringify(s).slice(0, 400));
