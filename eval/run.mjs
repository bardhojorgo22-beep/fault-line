// Runs the handover agent over the repositories in sets.json, several times each, and writes one JSON file per run.
// Real model calls on the free tier, real traces. Finished runs are skipped, so it can be stopped and started again.
//
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   npm --prefix api ci && node eval/run.mjs --max-writer 60
//
//   --max-writer N   writer-model requests this invocation may send (required)
//   --day-cap N      writer-model requests the evaluation may send in one quota day, all invocations together (250)
//   --sets a,b       development, heldOut (both)
//   --runs N         runs per repository (from sets.json)
//   --only owner/repo
//   --no-grade       leave the grading to eval/grade.mjs
//
// Exit code: 0 everything asked for is on disk, 2 stopped by a cap or the daily quota.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { VERSION } from '../api/_lib/agent/version.js';
import { gradeBrief } from './grader.mjs';
import { RESULTS, LEDGER, readLedger, sent, quotaDay, usedOnDay, countsAsWriter, meteredFetch, metricsOf } from './lib.mjs';

const { values: args } = parseArgs({ options: {
  'max-writer': { type: 'string' }, 'day-cap': { type: 'string', default: '250' }, sets: { type: 'string', default: 'development,heldOut' },
  runs: { type: 'string' }, only: { type: 'string' }, 'no-grade': { type: 'boolean', default: false },
} });
const maxWriter = Number(args['max-writer']);
const dayCap = Number(args['day-cap']);
if (!(maxWriter > 0) || !(dayCap > 0)) { console.error('Say how many writer requests this may use: --max-writer N'); process.exit(1); }
if (!process.env.GEMINI_API_KEY) { console.error('GEMINI_API_KEY is not set.'); process.exit(1); }
if (!process.env.SENTRY_DSN) console.error('SENTRY_DSN is not set: the runs will have no traces.');

const ROOM = 8; // a run is not started with fewer writer requests than this left: it would likely be cut off
const sets = JSON.parse(readFileSync(new URL('./sets.json', import.meta.url), 'utf8'));
const names = args.sets.split(',').filter(s => Array.isArray(sets[s]));
const runs = Number(args.runs || sets.runsPerRepo);

// Round by round, and the two sets taken in turn, so that a stop part way leaves every repository with some runs.
const jobs = [];
for (let n = 1; n <= runs; n++) {
  for (let i = 0; i < Math.max(...names.map(s => sets[s].length)); i++) {
    for (const set of names) {
      const entry = sets[set][i];
      if (!entry || (args.only && entry.repo !== args.only)) continue;
      const id = `${set}/${entry.repo.replace('/', '__')}.${n}`;
      jobs.push({ set, ...entry, n, id, file: `${RESULTS}${VERSION}/${set}/${entry.repo.replace('/', '__')}.${n}.json` });
    }
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => usedOnDay(readLedger(), quotaDay(), countsAsWriter);
const writerSince = t => sent(readLedger()).filter(e => e.t >= t && countsAsWriter(e)).length;
let used = 0; // writer requests of this invocation
let stopped = null;
const one = fileURLToPath(new URL('./one.mjs', import.meta.url));

for (const job of jobs) {
  if (existsSync(job.file)) continue;
  const left = Math.min(maxWriter - used, dayCap - today());
  if (left < ROOM) { stopped = `request cap (${used} of ${maxWriter} this invocation, ${today()} of ${dayCap} on quota day ${quotaDay()})`; break; }
  // Start a run only into a quiet minute, so that pacing does not have to slow the run being measured.
  for (;;) {
    const recent = sent(readLedger()).filter(e => Date.now() - e.t < 60000);
    if (recent.length <= 3) break;
    await sleep(3000);
  }
  const before = Date.now();
  const out = `${tmpdir()}/fl-eval-${process.pid}-${Date.now()}.json`;
  const startedAt = new Date().toISOString();
  await new Promise(resolve => {
    const child = execFile(process.execPath, [one], {
      env: { ...process.env, FAULT_LINE_ENVIRONMENT: 'eval', EVAL_JOB: JSON.stringify({ repo: job.repo, commit: job.commit, person: job.person, id: job.id, ledger: LEDGER, budget: left, out }) },
      maxBuffer: 20e6, timeout: 300_000,
    }, () => resolve());
    child.stderr.pipe(process.stderr);
  });
  used += writerSince(before);
  if (!existsSync(out)) { console.log(`${job.id}: the process ended without a result; not recorded`); stopped = `a run's process ended without a result (${job.id})`; break; }
  const got = JSON.parse(readFileSync(out, 'utf8'));
  rmSync(out);
  if (got.stopped) { stopped = `${got.stopped} (during ${job.id}, which is not counted as a run)`; break; }

  const record = {
    schema: 1, agentVersion: VERSION, set: job.set, repo: job.repo, commit: job.commit, person: job.person, language: job.language, n: job.n,
    startedAt, quotaDay: quotaDay(Date.parse(startedAt)),
    metrics: metricsOf({ run: got.run, failed: got.failed, grade: null, totalMs: got.totalMs }),
    requests: got.requests, pacedMs: got.pacedMs, sentry: got.sentry,
    failed: got.failed, grade: null, run: got.run,
  };
  const save = () => writeFileSync(job.file, `${JSON.stringify(record, null, 1)}\n`);
  mkdirSync(`${RESULTS}${VERSION}/${job.set}`, { recursive: true });
  save(); // before grading, so that a stop during the grading cannot lose the run

  let graderStopped = null;
  if (got.run && !args['no-grade']) {
    const at = Date.now();
    const fetchImpl = meteredFetch({ run: `grade:${job.id}`, onStop: reason => { graderStopped = reason; } });
    record.grade = await gradeBrief(got.run.brief, { key: process.env.GEMINI_API_KEY, fetchImpl, timeoutMs: 30_000, waitMs: 10_000 });
    record.metrics = metricsOf({ run: got.run, failed: got.failed, grade: record.grade, totalMs: got.totalMs });
    save();
    used += writerSince(at);
  }
  const m = record.metrics;
  console.log(m.ok
    ? `${job.id}: claims ${m.claimsKept}/${m.claimsTotal} kept; graded ${m.gradedClaims ?? '-'}: ${m.fullyShown ?? '-'} shown, ${m.partlyShown ?? '-'} partly; ${m.inputTokens} in; ${m.agentSeconds.toFixed(1)} s; writer requests ${used}/${maxWriter} (day ${today()}/${dayCap}); spans ${got.sentry.spansSent}; ${m.models.join(',')}`
    : `${job.id}: failed (${m.error}); writer requests ${used}/${maxWriter} (day ${today()}/${dayCap})`);
  if (graderStopped) { stopped = `${graderStopped} (while grading ${job.id}; grade it later with eval/grade.mjs)`; break; }
}

const missing = jobs.filter(j => !existsSync(j.file)).map(j => ({ set: j.set, repo: j.repo, n: j.n }));
const notRun = `${RESULTS}${VERSION}/not-run.json`;
if (!args.only) {
  if (missing.length) { mkdirSync(`${RESULTS}${VERSION}`, { recursive: true }); writeFileSync(notRun, `${JSON.stringify({ writtenAt: new Date().toISOString(), why: stopped || 'not asked for', runs: missing }, null, 1)}\n`); }
  else rmSync(notRun, { force: true });
}
console.log(`${jobs.length - missing.length} of ${jobs.length} runs on disk; ${used} writer requests in this invocation, ${today()} on quota day ${quotaDay()}.${stopped ? ` Stopped: ${stopped}.` : ''}`);
process.exit(stopped ? 2 : 0);
