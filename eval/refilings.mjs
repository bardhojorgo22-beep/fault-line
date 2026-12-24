// What a second filing costs, and how many of them this checkout's check would have made unnecessary. No model, no network.
//   node eval/refilings.mjs          (uses results/traces/replay-v44.json, written by replay-filings.mjs)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { RESULTS } from './lib.mjs';

const json = f => JSON.parse(readFileSync(f, 'utf8'));
const replay = json(`${RESULTS}traces/replay-v44.json`);
const runs = [];
for (const v of ['v39', 'v40', 'v41', 'v42']) for (const set of ['development', 'fresh']) {
  const dir = `${RESULTS}${v}/${set}`;
  if (existsSync(dir)) for (const f of readdirSync(dir).filter(x => /\.\d+\.json$/.test(x))) { const { run } = json(`${dir}/${f}`); if (run?.checks?.length) runs.push(run); }
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const once = runs.filter(r => r.checks.length === 1), twice = runs.filter(r => r.checks.length > 1);
/** When the checks of the first filing were done. */
const filed = r => { const k = r.steps.findIndex(s => s.label.startsWith('Checked')); return r.steps[r.steps[k + 1]?.label.startsWith('Second reader') ? k + 1 : k].at; };
console.log(`${runs.length} runs, ${twice.length} filed twice`);
for (const [name, set] of [['once', once], ['twice', twice]]) console.log(`filed ${name}: median ${(median(set.map(r => r.ms)) / 1000).toFixed(1)} s, mean input ${Math.round(mean(set.map(r => r.usage.input)))} tokens`);
console.log(`the second round: median ${(median(twice.map(r => r.ms - filed(r))) / 1000).toFixed(1)} s, ${Math.round(mean(twice.map(r => (r.ms - filed(r)) / r.ms)) * 100)}% of the run on average`);
const git = twice.filter(r => !r.checks[0].support?.notShown);
const none = git.filter(r => replay.find(x => x.t === r.traceId.slice(0, 8) && x.nth === 1)?.refused === 0);
console.log(`${git.length} of them had nothing refused by the second reader; in ${none.length} of those the new check refuses nothing`);
