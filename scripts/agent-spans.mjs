// The spans of one run, cut down to what the page can show: exactly the attributes this agent wrote, long values
// shortened. Everything here was already sent to Sentry, from public repositories with people removed.
const KEEP = /^(gen_ai\.|fault_line\.|claims_|error\.type$|http\.response\.status_code$)/;
export const CUT = 600;

/** spans: the items of Sentry's span envelopes; traceId: the run's. -> in start order, times in ms from the first. */
export function compactSpans(spans, traceId) {
  const mine = spans.filter(s => s.trace_id === traceId).sort((a, b) => a.start_timestamp - b.start_timestamp);
  const t0 = mine[0]?.start_timestamp || 0;
  const value = v => {
    const text = typeof v === 'string' ? v : JSON.stringify(v);
    return text.length > CUT ? `${text.slice(0, CUT)}… (${text.length - CUT} more characters)` : v;
  };
  return mine.map(s => ({
    id: s.span_id,
    parent: s.parent_span_id || null,
    name: s.name,
    op: s.attributes?.['sentry.op']?.value || '',
    at: Math.round((s.start_timestamp - t0) * 1000),
    ms: Math.round((s.end_timestamp - s.start_timestamp) * 1000),
    ok: s.status !== 'error',
    attributes: Object.fromEntries(Object.entries(s.attributes || {}).filter(([k]) => KEEP.test(k)).map(([k, v]) => [k, value(v.value)])),
  }));
}
