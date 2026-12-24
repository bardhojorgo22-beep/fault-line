// Does the second reader notice a question that has the code the wrong way round, and does it leave the others alone?
// Sends the questions of question-set.json to this checkout's second reader, ten at a time, as a run would.
//   node eval/questions.mjs --dry            what would be sent, without sending
//   node eval/questions.mjs                  needs GEMINI_API_KEY; saves after each request and goes on where it stopped
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { judgePrompt, judgeSupport } from '../api/_lib/agent/support.js';
import { RESULTS, meteredFetch } from './lib.mjs';

const READER = 'gemini-3.1-flash-lite', BATCH = 10, OUT = `${RESULTS}questions-v45.json`;
const set = JSON.parse(readFileSync(new URL('./question-set.json', import.meta.url), 'utf8'));
// Mixed in a fixed order, so that the ones made for the test are not all in the same requests.
const mix = i => (i * 67) % 159;
const all = [...set.real, ...set.made].map((q, i) => ({ id: i, ...q })).sort((a, b) => mix(a.id) - mix(b.id) || a.id - b.id);
const items = all.map(q => ({ section: 'questions', text: q.question, ...(q.why ? { why: q.why } : {}), citations: q.citations }));
if (process.argv.includes('--dry')) { console.log(judgePrompt(items.slice(0, BATCH)), `\n\n${items.length} questions, ${Math.ceil(items.length / BATCH)} requests`); process.exit(); }

const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const fetchImpl = meteredFetch({ run: 'questions-v45', perMinute: 6 });
for (let k = 0; k < all.length; k += BATCH) {
  const batch = all.slice(k, k + BATCH);
  if (batch.every(q => q.id in done)) continue;
  try {
    const { verdicts } = await judgeSupport(items.slice(k, k + BATCH), { model: READER, key: process.env.GEMINI_API_KEY, fetchImpl, timeoutMs: 30000 });
    batch.forEach((q, i) => { done[q.id] = { made: !!q.made, repo: q.repo, question: q.question, ...(verdicts[i] ?? { verdict: null }) }; });
    writeFileSync(OUT, `${JSON.stringify(done, null, 1)}\n`);
  } catch (e) { console.error(`request ${k / BATCH + 1}: ${e.code || e.message}`); }
}
const said = Object.values(done);
const count = (list, v) => list.filter(x => x.verdict === v).length;
for (const [name, list] of [['real', said.filter(x => !x.made)], ['made', said.filter(x => x.made)]]) console.log(`${name}: ${list.length} read, ${count(list, 'contradicted')} contradicted, ${count(list, 'fits')} fit, ${count(list, null)} without an answer`);
for (const x of said) if (x.made !== (x.verdict === 'contradicted')) console.log(`${x.made ? 'MISSED ' : 'FLAGGED'} ${x.repo}: ${x.question} (${x.why ?? ''})`);
