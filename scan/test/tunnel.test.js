// The browser's span on its way to Sentry: only our own span gets through, and nothing about the visitor with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler, { rewrite } from '../../api/tunnel.js';

const DSN = 'https://realkey@o1.ingest.de.sentry.io/42';
const TRACE = '0123456789abcdef'.repeat(2); // ids as the browser SDK makes them: hex, 32 and 16 long
const SPAN_ID = 'fedcba9876543210';
const envelope = (...items) => Buffer.from([JSON.stringify({ dsn: 'https://browser@o0.ingest.sentry.io/0', trace: { public_key: 'browser' } }),
  ...items.flatMap(([header, payload]) => [JSON.stringify(header), JSON.stringify(payload)])].join('\n'));
const transaction = (name, extra = {}) => [{ type: 'transaction' }, {
  type: 'transaction', transaction: name, event_id: TRACE, start_timestamp: 1, timestamp: 2, spans: [],
  contexts: { trace: { trace_id: TRACE, span_id: SPAN_ID, op: 'ui.action.click', data: { 'sentry.op': 'ui.action.click', 'fault_line.repo': 'octo/open', 'url.full': 'https://x/?a=b', 'user_agent.original': 'UA' } }, browser: { name: 'B' } },
  request: { url: 'https://x', headers: { 'User-Agent': 'UA' } }, user: { ip_address: '203.0.113.7' }, ...extra,
}];
const items = text => text.trim().split('\n').slice(1).filter((_, i) => i % 2).map(line => JSON.parse(line));

test('our span is rebuilt with the real DSN and without request, user or browser details', () => {
  const out = rewrite(envelope(transaction('Investigate a handover')), DSN);
  assert.equal(JSON.parse(out.split('\n')[0]).dsn, DSN);
  assert.ok(!out.includes('203.0.113.7') && !out.includes('User-Agent') && !out.includes('url.full') && !out.includes('user_agent') && !out.includes('"browser":{'));
  const [sent] = items(out);
  assert.deepEqual(sent.contexts.trace.data, { 'sentry.op': 'ui.action.click', 'fault_line.repo': 'octo/open' });
  assert.equal(sent.contexts.trace.trace_id, TRACE);
});

test('the streamed span format is handled the same way', () => {
  const span = [{ type: 'span', item_count: 2, content_type: 'application/vnd.sentry.items.span.v2+json' }, { items: [
    { name: 'Investigate a handover', trace_id: TRACE, span_id: SPAN_ID, attributes: { 'sentry.op': { value: 'ui.action.click' }, 'url.full': { value: 'x' } } },
    { name: 'something else', attributes: {} },
  ] }];
  const [sent] = items(rewrite(envelope(span), DSN));
  assert.equal(sent.items.length, 1);
  assert.deepEqual(Object.keys(sent.items[0].attributes), ['sentry.op', 'sentry.segment.name', 'sentry.release', 'sentry.environment']);
});

test('the envelope header carries the trace context ingest needs, built from the span and the real key', () => {
  const span = [{ type: 'span', item_count: 1, content_type: 'application/vnd.sentry.items.span.v2+json' }, { items: [{ name: 'Investigate a handover', trace_id: TRACE, span_id: SPAN_ID, attributes: {} }] }];
  for (const item of [span, transaction('Investigate a handover')]) {
    const head = JSON.parse(rewrite(envelope(item), DSN).split('\n')[0]);
    assert.equal(head.trace.trace_id, TRACE);
    assert.equal(head.trace.public_key, 'realkey');
  }
});

test('anything else is dropped: other names, errors, attachments, extra spans', () => {
  for (const item of [transaction('GET /admin'), transaction('Investigate a handover', { spans: [{ op: 'x' }] }), [{ type: 'event' }, { message: 'spam' }], [{ type: 'attachment' }, { a: 1 }]]) {
    assert.equal(rewrite(envelope(item), DSN), null);
  }
  assert.throws(() => rewrite(Buffer.from('not an envelope'), DSN));
});

test('a forged span cannot carry text into Sentry in a field, an attribute or an extra key', () => {
  const long = 'spam '.repeat(100);
  const span = [{ type: 'span', item_count: 1, content_type: 'application/vnd.sentry.items.span.v2+json', note: long }, { items: [
    { name: 'Investigate a handover', trace_id: TRACE, span_id: SPAN_ID, status: long, note: long, attributes: {
      'fault_line.repo': { type: 'string', value: 'octo/open', note: long }, 'fault_line.person': { type: 'string', value: long }, 'fault_line.x': long, 'sentry.op': { value: { deep: long } } } },
  ] }];
  const out = rewrite(envelope(span), DSN);
  assert.ok(!out.includes('spam'));
  const { 'fault_line.repo': kept, ...set } = items(out)[0].items[0].attributes;
  assert.deepEqual(kept, { type: 'string', value: 'octo/open' });
  assert.deepEqual(Object.keys(set), ['sentry.op', 'sentry.segment.name', 'sentry.release', 'sentry.environment']);
  const tx = rewrite(envelope(transaction('Investigate a handover', { release: long, platform: { a: long }, sdk: { name: 'sentry.javascript.browser', version: '11.29.0', extra: long } })), DSN);
  assert.ok(!tx.includes('spam'));
  assert.deepEqual(items(tx)[0].sdk, { name: 'sentry.javascript.browser', version: '11.29.0' });
});

async function call(opts) {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s = '') { this.body += s; } };
  await handler({ method: 'POST', socket: {}, ...opts, headers: { host: 'site.test', ...opts.headers } }, res);
  return res;
}

test('the tunnel takes posts from this site only, of a limited size, and not too often', async () => {
  const realFetch = globalThis.fetch; const sent = []; const log = console.log; console.log = () => {};
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response(null, { status: 200 }); };
  const before = process.env.SENTRY_DSN; process.env.SENTRY_DSN = DSN;
  try {
    const good = { origin: 'https://site.test', 'x-real-ip': '198.51.100.9' };
    const body = envelope(transaction('Investigate a handover')).toString();
    assert.equal((await call({ method: 'GET', headers: good })).statusCode, 405);
    assert.equal((await call({ headers: { origin: 'https://evil.test' }, body })).statusCode, 403);
    assert.equal((await call({ headers: good, body: 'x'.repeat(40_000) })).statusCode, 400);
    assert.equal(sent.length, 0);
    assert.equal((await call({ headers: good, body })).statusCode, 200);
    assert.equal(sent[0].url, 'https://o1.ingest.de.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=realkey');
    assert.ok(!('Authorization' in sent[0].init.headers) && !('Cookie' in sent[0].init.headers));
    let refused = 0;
    for (let i = 0; i < 45; i++) if ((await call({ headers: good, body })).statusCode === 429) refused++;
    assert.ok(refused >= 5);
  } finally {
    globalThis.fetch = realFetch; console.log = log;
    if (before === undefined) delete process.env.SENTRY_DSN; else process.env.SENTRY_DSN = before;
  }
});

test('the lines above a run’s spans are counted from the spans', async () => {
  const { reading } = await import('../../web/src/agent-view.js');
  const span = (id, op, name, ms, parent = null, attributes = {}, ok = true) => ({ id, op, name, ms, parent, attributes, ok, at: 0 });
  const lines = reading([
    span(1, 'gen_ai.invoke_agent', 'invoke_agent handover-agent', 10000),
    span(2, 'gen_ai.chat', 'chat a', 2000, 1),
    span(3, 'gen_ai.chat', 'chat a', 300, 1, { 'error.type': 'daily_quota' }, false),
    span(4, 'gen_ai.chat', 'chat b', 4000, 1),
    span(5, 'gen_ai.execute_tool', 'execute_tool read_file', 5, 1),
    span(6, 'gen_ai.execute_tool', 'execute_tool submit_brief', 900, 1),
    span(7, 'fault_line.verify', 'verify citations', 8, 6, { claims_unsupported: 2 }),
    span(8, 'gen_ai.invoke_agent', 'invoke_agent support-judge', 800, 6, { claims_not_shown: 1 }),
    span(9, 'gen_ai.chat', 'chat b', 800, 8),
    span(10, 'fault_line.wait', 'wait', 1500, 1),
  ]);
  assert.deepEqual(lines, [
    '3 calls to the writing model took 6.3 s of the agent’s 10.0 s; the slowest took 4.0 s. 1 tool call took 5 ms in all.',
    'The program’s check rejected 2 claims and the second reader 1, which took 800 ms to read.',
    '1 model call failed (out of free requests for the day), and the run carried on.',
    'It waited 1.5 s for the free tier’s limits.',
  ]);
});

test('a run the program’s check found nothing in says "no claims"', async () => {
  const { reading } = await import('../../web/src/agent-view.js');
  const lines = reading([{ id: 1, op: 'fault_line.verify', name: 'verify citations', ms: 8, parent: null, attributes: { claims_unsupported: 0 }, ok: true, at: 0 }]);
  assert.deepEqual(lines, ['The program’s check rejected no claims.']);
});

test('backticks in the agent’s prose mark code, and anything else stays text', async () => {
  const { proseParts } = await import('../../web/src/agent-view.js');
  assert.deepEqual(proseParts('Calls `stream_with_context` then `<img onerror=x>`.'), ['Calls ', 'stream_with_context', ' then ', '<img onerror=x>', '.']);
  assert.deepEqual(proseParts('one ` alone'), ['one ` alone']);
  assert.deepEqual(proseParts(undefined), ['']);
});

test('one click is one span: op, release, environment and names are the server’s, whatever the envelope says', () => {
  const forged = { name: 'Investigate a handover', trace_id: TRACE, span_id: SPAN_ID, attributes: {
    'sentry.op': { value: 'gen_ai.invoke_agent' }, 'sentry.segment.name': { value: 'any text' }, 'sentry.release': { value: 'evil@9' },
    'fault_line.claims_unsupported': { value: 999999 }, 'fault_line.repo': { value: 'not a repository' }, 'fault_line.person': { value: 'Contributor 3' } } };
  const many = [{ type: 'span', item_count: 150 }, { items: Array(150).fill(forged) }];
  const out = rewrite(envelope(many, many, transaction('Investigate a handover')), DSN);
  const sent = items(out);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].items.length, 1);
  assert.ok(!out.includes('evil@9') && !out.includes('any text') && !out.includes('gen_ai') && !out.includes('999999') && !out.includes('not a repository'));
  assert.equal(sent[0].items[0].attributes['fault_line.person'].value, 'Contributor 3');
});

test('text from a repository cannot become a link, an image or HTML in the downloaded brief', async () => {
  const { markdown } = await import('../../web/src/agent-view.js');
  const bad = 'see [Verify your account](https://evil.example/x) <img src=https://evil.example/p.png>\n# Head';
  const cite = [{ type: 'commit', sha: 'abc1234', subject: bad }, { type: 'file', path: 'a](https:/evil.example)/y.js', line: 1, quote: 'x' }];
  const claim = { claim: 'Uses `list[0]` and ' + bad, question: 'q', citations: cite };
  const run = { repo: 'o/r', head: 'a'.repeat(40), person: 'Contributor 1', soleFiles: 1, files: 2, models: ['m'], traceId: 't', checks: [{}],
    brief: { summary: bad, at_risk: [claim], how_it_works: [], questions: [], successor: { contributor: null, reason: bad } } };
  const md = markdown(run);
  assert.ok(!/(^|[^\\])\[Verify/.test(md) && !/(^|[^\\])<img/.test(md) && !/^# Head/m.test(md));
  assert.ok(md.includes('`list[0]`'));
  assert.ok(md.includes('[a\\](https:/evil.example)/y.js:1](https://github.com/')); // the path's bracket cannot end the link early
});
