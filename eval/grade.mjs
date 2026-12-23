// Grading after the fact, from the saved briefs. No agent runs.
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   node eval/grade.mjs                        grade the runs of the current version that have no grade yet
//   node eval/grade.mjs --independent          a second model reads a sample: the first run of each repository
//   --version v39    --limit N (independent: at most 15 requests a quota day, whatever is asked)
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { VERSION } from '../api/_lib/agent/version.js';
import { gradeBrief, INDEPENDENT_MODEL } from './grader.mjs';
import { RESULTS, meteredFetch, metricsOf } from './lib.mjs';

const { values: args } = parseArgs({ options: { independent: { type: 'boolean', default: false }, version: { type: 'string', default: VERSION }, limit: { type: 'string', default: '12' } } });
const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('GEMINI_API_KEY is not set.'); process.exit(1); }

const files = [];
for (const set of ['development', 'heldOut']) {
  const at = `${RESULTS}${args.version}/${set}`;
  if (existsSync(at)) for (const f of readdirSync(at).filter(x => x.endsWith('.json')).sort()) files.push(`${at}/${f}`);
}
const read = f => JSON.parse(readFileSync(f, 'utf8'));
let todo;
if (args.independent) {
  // The first run with a brief of each repository, the two sets taken in turn.
  const first = new Map();
  for (const f of files) { const r = read(f); if (r.run && !first.has(r.repo)) first.set(r.repo, { f, set: r.set, done: r.independent && !r.independent.failed }); }
  const bySet = ['development', 'heldOut'].map(s => [...first.values()].filter(x => x.set === s));
  const taken = [];
  for (let i = 0; i < Math.max(...bySet.map(l => l.length)); i++) for (const list of bySet) if (list[i]) taken.push(list[i]);
  todo = taken.slice(0, Number(args.limit)).filter(x => !x.done).map(x => x.f);
} else todo = files.filter(f => { const r = read(f); return r.run && (!r.grade || r.grade.failed); });

let stopped = null;
for (const f of todo) {
  const record = read(f);
  const fetchImpl = meteredFetch({ run: `${args.independent ? 'independent' : 'grade'}:${record.set}/${record.repo}.${record.n}`, onStop: reason => { stopped = reason; } });
  const grade = await gradeBrief(record.run.brief, { key, fetchImpl, ...(args.independent ? { model: INDEPENDENT_MODEL, attempts: 2 } : {}) });
  if (stopped) { console.log(`stopped: ${stopped}`); break; }
  if (args.independent) record.independent = grade;
  else { record.grade = grade; record.metrics = metricsOf({ run: record.run, failed: record.failed, grade, totalMs: record.metrics.totalSeconds * 1000 }); }
  writeFileSync(f, `${JSON.stringify(record, null, 1)}\n`);
  console.log(`${record.set}/${record.repo}.${record.n}: ${grade.failed ? `not graded (${grade.failed})` : `${grade.items.filter(i => i.verdict === 'shown').length} of ${grade.items.length} items shown`}`);
  if (grade.failed === 'daily_quota') break;
  if (args.independent) await new Promise(r => setTimeout(r, 13_000)); // that model allows 5 requests a minute
}
console.log(`${todo.length} brief(s) looked at.`);
process.exit(stopped ? 2 : 0);
