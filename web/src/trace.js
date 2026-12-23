// The browser's end of a run's trace: one span, from the click to the finished brief. It is sent to this site's own
// /api/tunnel, which forwards it, so the Content-Security-Policy stays default-src 'self' and the real Sentry address
// never reaches the browser. Nothing is captured automatically: no URLs, clicks, errors or browser details.
export const SPAN = 'Investigate a handover';

let sdk = null;
async function load() {
  const Sentry = await import('./sentry-browser.js');
  Sentry.init({
    dsn: 'https://browser@o0.ingest.sentry.io/0', // a placeholder: the tunnel puts the real one in
    tunnel: '/api/tunnel',
    tracesSampleRate: 1,
    defaultIntegrations: false,
    sendClientReports: false,
  });
  return Sentry;
}

/** Runs fn(headers) inside the span; headers carry the trace to the server. Tracing never stops the run itself. */
export async function traced(attributes, fn) {
  let Sentry;
  try { Sentry = await (sdk ||= load()); } catch { sdk = null; return fn({}); }
  try {
    // A trace of its own for every request: otherwise the SDK keeps one trace for as long as the page is open. The turns
    // of a conversation are tied together by the conversation ID, on the server.
    return await Sentry.startNewTrace(() => Sentry.startSpan({ op: 'ui.action.click', name: SPAN, forceTransaction: true, attributes }, () => {
      const trace = Sentry.getTraceData()['sentry-trace'];
      return fn(trace ? { 'sentry-trace': trace } : {});
    }));
  } finally { Sentry.flush(3000).catch(() => {}); }
}
