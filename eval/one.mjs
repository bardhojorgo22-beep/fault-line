// One run of the agent on one repository, in its own process: the agent keeps a cache of finished runs and its own
// pacing in memory, and a second run of the same question must really run again. Started by run.mjs, not by hand.
// It uses the same code path as the website (api/agent.js runFor), with tracing on and environment "eval".
import { writeFileSync } from 'node:fs';
import { runFor, agentConfig, traced } from '../api/agent.js';
import { startSentry, flushSentry, Sentry } from '../api/_lib/agent/sentry.js';
import { meteredFetch } from './lib.mjs';

const job = JSON.parse(process.env.EVAL_JOB);
const sentry = { environment: process.env.FAULT_LINE_ENVIRONMENT || null, on: false, spansSent: 0, rejectedSends: 0, dropped: [] };
// Counts what leaves for Sentry and what it answered, so that a trace id in the results is not taken on trust.
sentry.on = startSentry(process.env, {
  transport: options => {
    const base = Sentry.makeNodeTransport(options);
    return {
      send: async envelope => {
        let spans = 0;
        for (const [header, payload] of envelope[1]) {
          if (header.type === 'span') spans += payload.items.length;
          if (header.type === 'client_report') sentry.dropped.push(payload?.discarded_events);
        }
        try {
          const answer = await base.send(envelope);
          if (!answer?.statusCode || answer.statusCode >= 300) sentry.rejectedSends++; else sentry.spansSent += spans;
          return answer;
        } catch (e) { sentry.rejectedSends++; throw e; }
      },
      flush: timeout => base.flush(timeout),
    };
  },
});

const [owner, repo] = job.repo.split('/');
const halt = new AbortController();
let stopped = null;
const fetchImpl = meteredFetch({ ledger: job.ledger, run: job.id, budget: job.budget, onStop: reason => { stopped ||= reason; halt.abort(Object.assign(new Error(reason), { code: 'eval_stop' })); } });

let run = null;
let failed = null;
const started = Date.now();
try {
  await traced({}, () => runFor({
    cfg: agentConfig(), ref: { owner, repo }, personId: job.person, at: job.commit, fetchImpl,
    signal: AbortSignal.any([AbortSignal.timeout(240_000), halt.signal]), // the website's own limit for a run
    write: m => { if (m.type === 'result') run = m.run; },
  }));
} catch (e) {
  failed = { code: e.code || e.name, message: String(e.message).slice(0, 300), traceId: e.traceId ?? null, steps: e.steps ?? [] };
}
const totalMs = Date.now() - started;
await flushSentry(8000);
if (run) delete run.followToken; // signed with a key made up for this process
writeFileSync(job.out, JSON.stringify({ run, failed, stopped, totalMs, pacedMs: fetchImpl.stats.pacedMs, requests: fetchImpl.stats, sentry }));
process.exit(0);
