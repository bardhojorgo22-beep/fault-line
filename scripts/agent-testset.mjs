// The handover agent's fixed test set: three well-known public repositories at fixed commits, the same contributor
// each time, so that a change to the agent can be compared with the version before it. Real model calls, real traces.
//
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   npm --prefix api ci && node scripts/agent-testset.mjs
//
// Writes docs/agent-evals/<version>.json (or <version>-<suffix>.json if a suffix is given). A run that cannot happen (quota, outage) is recorded as such, not skipped.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runFor, agentConfig, traced } from '../api/agent.js';
import { startSentry, flushSentry } from '../api/_lib/agent/sentry.js';
import { VERSION } from '../api/_lib/agent/version.js';
import { grade } from './agent-grade.mjs';

export const TEST_SET = [
  { repo: 'pallets/click', at: '656c391b60c93f2cb052967f7e9c66a8d678900d', person: 'c1' },
  { repo: 'expressjs/express', at: '43fca52d28a422c8be48fd489cbd4f2d6152bab6', person: 'c1' },
  { repo: 'spf13/cobra', at: '7e347144575b042e329f09a3d14110197f6d293a', person: 'c1' },
];

// Never 'production', whatever the shell has: these runs are kept apart from the live site's.
startSentry({ ...process.env, FAULT_LINE_ENVIRONMENT: process.env.FAULT_LINE_ENVIRONMENT || 'eval' });
const rows = [];
for (const { repo, at, person } of TEST_SET) {
  const [owner, name] = repo.split('/');
  const started = Date.now();
  let run = null;
  let failed = null;
  try {
    await traced({}, () => runFor({ cfg: agentConfig(), ref: { owner, repo: name }, personId: person, at, signal: AbortSignal.timeout(280_000), write: m => { if (m.type === 'result') run = m.run; } }));
  } catch (e) { failed = { code: e.code || e.name, message: e.message, traceId: e.traceId ?? null }; }
  await flushSentry(8000);
  const row = run ? {
    repo, commit: at.slice(0, 7), traceId: run.traceId, models: run.models, totalMs: Date.now() - started, agentMs: run.ms, waitMs: Math.round(run.waitMs),
    modelCalls: run.usage.calls, toolCalls: run.toolCalls, inputTokens: run.usage.input, outputTokens: run.usage.output,
    claimsFirst: run.checks[0].claims, unsupportedFirst: run.checks[0].rejected, claims: run.tally.kept + run.tally.thrownOut, unsupported: run.tally.thrownOut, kept: run.tally.kept, shownByQuote: run.tally.shown, partlyShown: run.tally.partly, filings: run.checks.length,
    successor: run.brief.successor?.contributor ?? null,
    filesRead: run.read.files, linesRead: run.read.lines, fileCitations: run.read.fileCitations, belowLine60: run.read.belowLine60, whyCitations: run.read.why,
    atRisk: run.brief.at_risk.length,
    renamedFields: run.checks.reduce((n, c) => n + (c.renamedFields || 0), 0),
    escapedQuotes: run.checks.reduce((n, c) => n + (c.escapedQuotes || 0), 0),
    reasons: run.checks.flatMap(c => c.reasons.map(r => `attempt ${c.attempt}: ${r}`)),
    graded: process.env.NO_GRADE ? undefined : await grade(run.brief), // does each quote show its claim? read by a model outside the agent
  } : { repo, commit: at.slice(0, 7), failed };
  rows.push(row);
  console.log(JSON.stringify({ ...row, reasons: row.reasons?.length, graded: row.graded && { ...row.graded, items: undefined } }));
}
const dir = fileURLToPath(new URL('../docs/agent-evals/', import.meta.url));
const name = [VERSION, process.argv[2]].filter(Boolean).join('-'); // a suffix, to keep a second set of rows for one version
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}${name}.json`, `${JSON.stringify({ version: VERSION, ranAt: new Date().toISOString(), rows }, null, 1)}\n`);
console.log(`wrote docs/agent-evals/${name}.json`);
process.exit(0);
