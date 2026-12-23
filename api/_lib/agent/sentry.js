// Sentry for the agent endpoint only. Automatic capture is switched off (no integrations, no headers, cookies, IPs or
// request bodies): Sentry receives exactly the spans and errors written in run.js, and nothing from other endpoints.
import * as Sentry from '@sentry/node';
import { VERSION } from './version.js';

let started = false;

/** Logs what was sent and what Sentry's ingest answered, so arrival can be checked from the function's log. */
const logged = options => {
  const base = Sentry.makeNodeTransport(options);
  return {
    send: async envelope => {
      const answer = await base.send(envelope);
      console.log(`sentry: sent ${envelope[1].map(([item]) => item.type).join('+')} -> ${answer?.statusCode ?? 'no answer'}`);
      // A client report is the SDK saying it dropped something. Say what and why (counts only).
      for (const [item, payload] of envelope[1]) if (item.type === 'client_report') console.log(`sentry: dropped ${JSON.stringify(payload?.discarded_events)}`);
      return answer;
    },
    flush: timeout => base.flush(timeout),
  };
};

export function startSentry(env = process.env, { transport = logged, force = false } = {}) {
  if (started && !force) return true;
  if (!env.SENTRY_DSN) return false;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    // A sampler, not a rate: with a rate, a caller's sentry-trace header ending in -0 would switch tracing off for the run.
    tracesSampler: () => 1,
    defaultIntegrations: false,
    environment: env.VERCEL_ENV || 'development',
    release: env.FAULT_LINE_RELEASE || `fault-line-agent@${VERSION}`,
    serverName: 'fault-line', // not the machine's host name
    transport,
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, stackFrameVariables: false,
      // Prompts and answers are recorded: they are made from public repositories only, with people removed.
      genAI: { inputs: true, outputs: true },
    },
  });
  started = true;
  return true;
}

/** Serverless functions are frozen after the response: send what is queued before ending it. */
export const flushSentry = (ms = 4000) => (started ? Sentry.flush(ms) : Promise.resolve(true));

export { Sentry };
