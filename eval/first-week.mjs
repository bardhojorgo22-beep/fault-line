// How much of the successor's first week the brief talks about, so that a change to the agent can be measured there.
// The files are the ones the page lists as "Read", and whether the brief says anything about one is decided by the
// page's own code (web/src/week.js), so this is the number a reader sees.
//
//   node eval/first-week.mjs saved                      the page's saved runs
//   node eval/first-week.mjs v39                        the development runs of one evaluated version
//   node eval/first-week.mjs v41=DIR/results/v41 v42    side by side, over the repositories both have
//
// No model is asked. Only the development set is read. A run saved without the ranking is ranked now, at the same
// commit, by scan/holdings.js, which reads the history from GitHub again. eval/first-week.sh makes the runs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyzeRepo } from '../scan/analyze.js';
import { holdings } from '../scan/holdings.js';
import { week } from '../web/src/week.js';
import { RESULTS, metricsOf, mean } from './lib.mjs';

const SAVED = fileURLToPath(new URL('../web/public/agent-runs/', import.meta.url));
const json = path => JSON.parse(readFileSync(path, 'utf8'));

/** The files a run's first week says to read, and how many of them the brief cites; null without a ranking. */
export function coverage(run) {
  const files = week(run)?.days.flatMap(d => d.files);
  return files ? { read: files.length, cited: files.filter(f => f.inBrief).length } : null;
}

/** 'saved', a version under eval/results, or label=directory -> { label, records }. */
function load(arg) {
  if (arg === 'saved') {
    const files = readdirSync(SAVED).filter(f => f.endsWith('.json') && f !== 'index.json' && !f.endsWith('.trace.json')).sort();
    return { label: 'saved', records: files.map(f => { const run = json(SAVED + f); return { repo: run.repo, run }; }) };
  }
  const at = arg.indexOf('=');
  const dir = `${at < 0 ? RESULTS + arg : arg.slice(at + 1)}/development`;
  if (!existsSync(dir)) throw new Error(`no runs in ${dir}`);
  return { label: at < 0 ? arg : arg.slice(0, at), records: readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => json(`${dir}/${f}`)) };
}

const scans = new Map(); // repo@commit#person -> the ranking
async function withRanking(record) {
  if (!record.run || record.run.holdings) return record;
  const id = `${record.repo}@${record.commit}#${record.person}`;
  if (!scans.has(id)) {
    const [owner, repo] = record.repo.split('/');
    let seen = null;
    const scan = await analyzeRepo({ owner, repo }, { at: record.commit, maxBytes: 60e6, inspect: x => { seen = x; } });
    scans.set(id, holdings(scan, seen.walk, seen.order, scan.people.findIndex(p => p.id === record.person)));
  }
  return { ...record, run: { ...record.run, holdings: scans.get(id) } };
}

/** The totals over one group of records. What a run does not have (no grade) is left out, never counted as 0. */
export function totals(records) {
  const done = records.filter(r => r.run);
  const rows = done.map(r => ({ ...coverage(r.run), m: metricsOf({ run: r.run, failed: r.failed, grade: r.grade ?? null }), requests: r.requests?.requests ?? null }));
  const sum = xs => xs.reduce((n, x) => n + (x || 0), 0);
  const graded = rows.filter(x => x.m.gradedClaims !== null);
  const asked = rows.filter(x => x.requests !== null);
  return {
    runs: done.length, failed: records.length - done.length,
    cited: sum(rows.map(x => x.cited)), read: sum(rows.map(x => x.read)),
    shown: graded.length ? sum(graded.map(x => x.m.fullyShown)) : null, claims: graded.length ? sum(graded.map(x => x.m.gradedClaims)) : null,
    inputTokens: mean(rows.map(x => x.m.inputTokens)), agentSeconds: mean(rows.map(x => x.m.agentSeconds)),
    requests: asked.length ? sum(asked.map(x => x.requests)) : null,
  };
}

const share = (a, b) => (a === null || !b ? '-' : `${a} of ${b} (${Math.round((100 * a) / b)}%)`);
const round = (x, d = 0) => (x === null ? '-' : x.toLocaleString('en-US', { maximumFractionDigits: d }));

export function table(sources) {
  // Side by side, only the repositories every one of them has: otherwise the totals are not of the same thing.
  const common = sources.map(s => new Set(s.records.map(r => r.repo))).reduce((a, b) => new Set([...a].filter(x => b.has(x))));
  const mine = sources.map(s => s.records.filter(r => common.has(r.repo)));
  const all = mine.map(totals);
  const row = (name, cell) => `| ${name} | ${all.map(cell).join(' | ')} |`;
  const head = name => [`| ${name} | ${sources.map(s => s.label).join(' | ')} |`, `|---|${sources.map(() => '---').join('|')}|`];
  return [
    `${common.size} repositories: ${[...common].join(', ')}`, '',
    ...head('Measure'),
    row('Runs with a brief (failed)', t => `${t.runs} (${t.failed})`),
    row('First-week "Read" files the brief cites', t => share(t.cited, t.read)),
    row('Claims fully shown, frozen grader', t => share(t.shown, t.claims)),
    row('Input tokens per run, mean', t => round(t.inputTokens)),
    row('Agent time per run, s, mean', t => round(t.agentSeconds, 1)),
    row('Gemini requests of the runs, grading not counted', t => round(t.requests)),
    '', ...head('First-week files cited, by repository'),
    ...[...common].map(repo => `| ${repo} | ${mine.map(list => { const t = totals(list.filter(r => r.repo === repo)); return `${t.cited} of ${t.read}`; }).join(' | ')} |`),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);
  if (!args.length) { console.error('Say which runs: saved, a version, or label=directory.'); process.exit(1); }
  const sources = args.map(load);
  for (const s of sources) for (const [i, r] of s.records.entries()) s.records[i] = await withRanking(r);
  console.log(table(sources));
}
