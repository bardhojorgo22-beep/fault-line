// POST /api/tunnel: the agent page's one browser span, forwarded to Sentry. The real DSN stays on the server.
// It is not an open relay: only our own span gets through, rebuilt from the parts we keep, with no request, user or
// browser details, and only so many times. Any script can post here, so every value kept must have the shape the page
// itself sends: ids, numbers and short fixed words, never free text.
import { randomBytes } from 'node:crypto';
import { send, refuse, sameOrigin } from './_lib/http.js';
import { visitor } from './_lib/agent/guard.js';
import { VERSION } from './_lib/agent/version.js';
import { FOLLOW_UPS } from './_lib/agent/questions.js';

const SPAN = 'Investigate a handover'; // the same name web/src/trace.js uses
const MAX_BYTES = 32_000;
const PER_VISITOR_PER_HOUR = 40;
const PER_DAY = 600;
// What may pass, and the shape of each. The op, names, release and environment are set here: a forged envelope cannot
// choose them. One thing a stranger can still choose is which "owner/name" the span says it was about.
const is = pattern => value => typeof value === 'string' && pattern.test(value);
const number = value => typeof value === 'number' && Number.isFinite(value);
const TRACE_ID = is(/^[0-9a-f]{32}$/);
const SPAN_ID = is(/^[0-9a-f]{16}$/);
const ORIGIN = is(/^[a-z][a-z0-9_]{0,19}(\.[a-z0-9_]{1,20}){0,3}$/);
const SOURCE = is(/^(custom|url|route|view|component|task)$/);
const SDK = { name: is(/^sentry\.javascript\.[a-z]{1,20}$/), version: is(/^\d{1,3}\.\d{1,3}\.\d{1,3}(-(alpha|beta|rc)\.\d{1,3})?$/) };
const FIELDS = {
  trace_id: TRACE_ID, span_id: SPAN_ID, parent_span_id: SPAN_ID, event_id: TRACE_ID, start_timestamp: number, end_timestamp: number,
  timestamp: number, is_segment: value => typeof value === 'boolean', status: is(/^(ok|error|internal_error|cancelled|unknown_error)$/),
  origin: ORIGIN, platform: is(/^javascript$/),
};
const ATTRIBUTES = {
  'sentry.origin': ORIGIN, 'sentry.source': SOURCE, 'sentry.span.source': SOURCE, 'sentry.sample_rate': number, 'sentry.segment.id': SPAN_ID,
  'sentry.sdk.name': SDK.name, 'sentry.sdk.version': SDK.version,
  'fault_line.repo': is(/^[A-Za-z0-9-]{1,39}\/[\w.-]{1,100}$/), 'fault_line.person': is(/^Contributor \d{1,6}$/),
  'fault_line.follow_up': value => typeof value === 'string' && Object.hasOwn(FOLLOW_UPS, value),
};
const environment = () => process.env.VERCEL_ENV || 'development';
const release = () => `fault-line-agent@${VERSION}`;
const text = value => ({ type: 'string', value });

const visits = new Map(); let day = ''; let today = 0;
const localSecret = randomBytes(32).toString('hex');

function admit(who, now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10);
  if (date !== day) { day = date; today = 0; visits.clear(); }
  const recent = (visits.get(who) || []).filter(t => now - t < 3600_000);
  if (today >= PER_DAY || recent.length >= PER_VISITOR_PER_HOUR) return false;
  visits.set(who, [...recent, now]); today++;
  return true;
}

/** An envelope is JSON lines: a header, then pairs of item header and payload (which may state its length in bytes). */
function parseEnvelope(buf) {
  let at = 0;
  const line = () => { const end = buf.indexOf(10, at); const stop = end < 0 ? buf.length : end; const out = buf.subarray(at, stop); at = stop + 1; return out; };
  JSON.parse(line().toString('utf8'));
  const items = [];
  while (at < buf.length && items.length < 10) {
    const head = line();
    if (!head.length) continue;
    const header = JSON.parse(head.toString('utf8'));
    let payload;
    if (Number.isInteger(header.length)) { payload = buf.subarray(at, at + header.length); at += header.length + 1; } else payload = line();
    items.push({ header, payload: JSON.parse(payload.toString('utf8')) });
  }
  return items;
}

/** The fields of `object` named in `names` whose values have the right shape. */
const shaped = (object, rules, names = Object.keys(rules)) => Object.fromEntries(names.filter(k => rules[k](object?.[k])).map(k => [k, object[k]]));
const typeName = value => (typeof value === 'string' ? 'string' : typeof value === 'boolean' ? 'boolean' : Number.isInteger(value) ? 'integer' : 'double');
/** Attributes come bare or as { type, value }. The second kind is rebuilt, so that nothing rides along inside it. */
const keep = object => Object.fromEntries(Object.entries(object || {}).flatMap(([key, given]) => {
  const typed = !!given && typeof given === 'object';
  const value = typed ? given.value : given;
  if (!Object.hasOwn(ATTRIBUTES, key) || !ATTRIBUTES[key](value)) return [];
  return [[key, typed ? { type: typeName(value), value } : value]];
}));
const identified = span => TRACE_ID(span?.trace_id) && SPAN_ID(span?.span_id);
const SPAN_FIELDS = ['span_id', 'trace_id', 'parent_span_id', 'start_timestamp', 'end_timestamp', 'is_segment', 'status'];
const SPAN_TYPE = 'application/vnd.sentry.items.span.v2+json';

/** The item as we are willing to send it, or null. */
function clean({ header, payload }) {
  if (header.type === 'transaction') {
    if (payload.transaction !== SPAN || (payload.spans || []).length) return null;
    const t = payload.contexts?.trace;
    if (!identified(t)) return null;
    const trace = { ...shaped(t, FIELDS, ['trace_id', 'span_id', 'status', 'origin']), op: 'ui.action.click', data: { 'sentry.op': 'ui.action.click', ...keep(t.data) } };
    const rest = { ...shaped(payload, FIELDS, ['event_id', 'start_timestamp', 'timestamp', 'platform']), release: release(), environment: environment() };
    return { header: { type: 'transaction' }, payload: { type: 'transaction', transaction: SPAN, ...rest, sdk: shaped(payload.sdk, SDK), contexts: { trace }, spans: [] } };
  }
  if (header.type === 'span') {
    const set = { 'sentry.op': text('ui.action.click'), 'sentry.segment.name': text(SPAN), 'sentry.release': text(release()), 'sentry.environment': text(environment()) };
    // The page sends one span for one click.
    const items = (payload.items || []).filter(s => s.name === SPAN && identified(s)).slice(0, 1)
      .map(s => ({ name: SPAN, ...shaped(s, FIELDS, SPAN_FIELDS), attributes: { ...keep(s.attributes), ...set } }));
    if (!items.length) return null;
    return { header: { type: 'span', item_count: items.length, ...(header.content_type === SPAN_TYPE ? { content_type: SPAN_TYPE } : {}) }, payload: { items } };
  }
  return null;
}

/** -> the envelope to send on, or null if nothing in it is ours. */
export function rewrite(buf, dsn) {
  const items = parseEnvelope(buf).map(clean).filter(Boolean).slice(0, 1);
  if (!items.length) return null;
  // Without this context in the envelope header, ingest answers 200 to a streamed span and then drops it. It is built
  // here from the span we kept, never taken from the browser.
  const [{ header: first, payload }] = items;
  const traceId = first.type === 'span' ? payload.items[0].trace_id : payload.contexts.trace.trace_id;
  const trace = { trace_id: traceId, public_key: new URL(dsn).username, sample_rate: '1', sampled: 'true', release: release(), environment: environment() };
  const lines = [JSON.stringify({ sent_at: new Date().toISOString(), dsn, trace })];
  for (const { header, payload } of items) {
    const body = JSON.stringify(payload);
    lines.push(JSON.stringify({ ...header, length: Buffer.byteLength(body) }), body);
  }
  return `${lines.join('\n')}\n`;
}

async function rawBody(req) {
  if (typeof req.body === 'string') return Buffer.from(req.body);
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > MAX_BYTES) throw new Error('too large'); chunks.push(Buffer.from(chunk)); }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.');
  if (!sameOrigin(req)) return refuse(res, 403, 'origin', 'Not from this site.');
  if (!process.env.SENTRY_DSN) return send(res, 200, {});
  if (!admit(visitor(req, process.env.SESSION_SECRET || localSecret))) return refuse(res, 429, 'limit', 'Too many.');
  let envelope; let target;
  try {
    const body = await rawBody(req);
    if (!body.length || body.length > MAX_BYTES) throw new Error('size');
    envelope = rewrite(body, process.env.SENTRY_DSN);
    const dsn = new URL(process.env.SENTRY_DSN);
    target = `${dsn.protocol}//${dsn.host}/api/${dsn.pathname.replace(/^\//, '')}/envelope/?sentry_version=7&sentry_key=${dsn.username}`;
  } catch { return refuse(res, 400, 'bad_input', 'Not an envelope this site sends.'); }
  if (!envelope) return send(res, 200, {});
  try {
    const answer = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/x-sentry-envelope' }, body: envelope, signal: AbortSignal.timeout(4000) });
    // The trace id is logged so that the page's span can be matched with the server's trace.
    console.log(`tunnel: forwarded trace ${/"trace_id":"([0-9a-f]{32})"/.exec(envelope)?.[1] ?? '?'} -> ${answer.status}`);
  } catch (e) { console.log(`tunnel: not forwarded (${e?.name})`); }
  return send(res, 200, {});
}
