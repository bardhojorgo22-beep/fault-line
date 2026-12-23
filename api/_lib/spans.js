// The spans of one run, cut down to what the page can show: exactly the attributes this agent wrote, long values
// shortened. Everything here is also sent to Sentry, and comes from public repositories with people removed.
// Used for the saved runs (scripts/agent-save-run.mjs) and, span by span, for a visitor's own run.

const KEEP = /^(gen_ai\.(?!response\.id$)|fault_line\.|claims_|error\.type$|http\.response\.status_code$)/;
export const CUT = 600;
// The second reader's own words are short, and the page reads them whole: each verdict and its reason.
const LONG = 8000;

function cut(v, max) {
  const text = typeof v === 'string' ? v : JSON.stringify(v);
  return text.length > max ? `${text.slice(0, max)}… (${text.length - max} more characters)` : v;
}

/** span: { id, parent, name, op, start, end (seconds), status, attributes: [[key, value]] }; t0: the clock's zero. */
function shape(span, t0) {
  const max = key => (span.op === 'gen_ai.decide' && /\.messages$/.test(key) ? LONG : CUT);
  return {
    id: span.id,
    parent: span.parent || null,
    name: span.name,
    op: span.op,
    at: Math.max(0, Math.round((span.start - t0) * 1000)),
    ms: Math.max(0, Math.round(((span.end ?? span.start) - span.start) * 1000)),
    ok: span.status !== 'error',
    attributes: Object.fromEntries(span.attributes.filter(([k]) => KEEP.test(k)).map(([k, v]) => [k, cut(v, max(k))])),
  };
}

/** spans: the items of Sentry's span envelopes; traceId: the run's. -> in start order, times in ms from the first. */
export function compactSpans(spans, traceId) {
  const mine = spans.filter(s => s.trace_id === traceId).sort((a, b) => a.start_timestamp - b.start_timestamp);
  const t0 = mine[0]?.start_timestamp || 0;
  return mine.map(s => shape({
    id: s.span_id, parent: s.parent_span_id, name: s.name, op: s.attributes?.['sentry.op']?.value || '',
    start: s.start_timestamp, end: s.end_timestamp, status: s.status,
    attributes: Object.entries(s.attributes || {}).map(([k, v]) => [k, v.value]),
  }, t0));
}

/**
 * Tells the page about each span under `root` (this request's own span) as it starts and as it ends: the same spans
 * Sentry is sent, so a visitor can watch the trace of their own run. tell(span): a span still running has open: true
 * and no attributes. -> { spans() in start order, stop() }. Without Sentry it hears nothing.
 */
export function watchSpans(Sentry, root, tell) {
  const client = Sentry.getClient();
  const none = { spans: () => [], stop() {} };
  if (!client || !root?.isRecording?.()) return none;
  const t0 = Sentry.spanToJSON(root).start_timestamp;
  const done = new Map();
  // Never let showing a trace break the run that is being traced.
  const hear = fn => span => {
    try {
      if (span === root || Sentry.getRootSpan(span) !== root) return;
      fn(Sentry.spanToJSON(span));
    } catch (e) { console.error('span not shown:', e?.name); }
  };
  const named = j => ({ id: j.span_id, parent: j.parent_span_id, name: j.name, op: j.attributes?.['sentry.op'] || '', start: j.start_timestamp, status: j.status });
  const off = [
    client.on('spanStart', hear(j => tell({ ...shape({ ...named(j), end: j.start_timestamp, attributes: [] }, t0), open: true }))),
    client.on('spanEnd', hear(j => {
      const span = shape({ ...named(j), end: j.end_timestamp, attributes: Object.entries(j.attributes || {}) }, t0);
      done.set(span.id, span);
      tell(span);
    })),
  ];
  return { spans: () => [...done.values()].sort((a, b) => a.at - b.at), stop: () => { for (const f of off) f?.(); } };
}
