// Runs in which the agent filed a list under a field name the live check does not know, and what the finished brief had.
//   node eval/lost-sections.mjs [folder of saved runs]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { tidyFiling } from '../api/_lib/agent/filing.js';
import { RESULTS } from './lib.mjs';

const SECTIONS = ['at_risk', 'how_it_works', 'questions'];
const json = f => JSON.parse(readFileSync(f, 'utf8'));
const runs = new Map();
const take = d => { const run = d.run ?? d; if (run.traceId) runs.set(run.traceId.slice(0, 8), run); };
for (const v of ['v39', 'v40', 'v41', 'v42']) for (const set of ['development', 'fresh']) {
  const dir = `${RESULTS}${v}/${set}`;
  if (existsSync(dir)) for (const f of readdirSync(dir).filter(x => /\.\d+\.json$/.test(x))) take(json(`${dir}/${f}`));
}
if (process.argv[2]) for (const f of readdirSync(process.argv[2]).filter(x => x.endsWith('.json'))) take(json(`${process.argv[2]}/${f}`));

for (const line of readFileSync(`${RESULTS}traces/filings-24dec.jsonl`, 'utf8').trim().split('\n')) {
  const filing = JSON.parse(line);
  const { brief } = tidyFiling(filing.args);
  const lost = SECTIONS.filter(k => !Array.isArray(filing.args[k]) && Array.isArray(brief[k]) && brief[k].length);
  if (!lost.length) continue;
  const run = runs.get(filing.t);
  console.log(filing.t, filing.v, run?.repo ?? '', '| lost:', lost.map(k => `${k} ${brief[k].length}`).join(', '),
    '| finished brief:', run?.brief ? SECTIONS.map(k => `${k} ${run.brief[k]?.length ?? 0}`).join(', ') : 'not saved');
}
