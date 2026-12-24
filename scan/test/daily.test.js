// The day's shared total of live runs counts runs that asked a model, as api/agent.js says it does. Its own file,
// because the endpoint keeps the count for as long as the process lives. No network: GitHub is faked over a real git pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/agent.js';
import { solves, PER_DAY } from '../../api/_lib/agent/guard.js';
import { pkt, FLUSH, concat } from '../pkt.js';
import { buildFixture, hasGit } from './fixture.js';

async function call(opts) {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, write(s) { this.body += s; }, end(s = '') { this.body += s; }, on() {} };
  await handler({ url: '/api/agent', method: 'POST', socket: {}, ...opts, headers: { host: 'site.test', ...opts.headers } }, res);
  return res;
}

test('a run that asked no model does not use up the day’s shared total', { skip: !hasGit() && 'git is not available' }, async t => {
  const fx = buildFixture();
  const realFetch = globalThis.fetch; const key = process.env.GEMINI_API_KEY;
  t.after(() => { globalThis.fetch = realFetch; if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key; });
  process.env.GEMINI_API_KEY = 'test-key-not-real';
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/github\.com\/octo\/open\.git\//, 'no model is asked');
    if (Buffer.from(init.body).includes('command=ls-refs')) return new Response(concat([pkt(`${fx.head} HEAD symref-target:refs/heads/main\n`), FLUSH]));
    return new Response(concat([pkt('packfile\n'), pkt(Buffer.concat([Buffer.from([1]), fx.pack])), FLUSH]));
  };
  // More visitors than the day's total, each asking about a contributor who is not there.
  for (let i = 1; i <= PER_DAY + 1; i++) {
    const headers = { origin: 'https://site.test', 'content-type': 'application/json', 'x-real-ip': `203.0.113.${i}` };
    const { ticket } = JSON.parse((await call({ method: 'GET', headers })).body);
    let n = 0; while (!solves(ticket, String(n))) n++;
    const res = await call({ headers, body: { repo: 'octo/open', person: 'c99', ticket, solution: String(n) } });
    assert.equal(res.statusCode, 200, `visitor ${i}: ${res.body}`);
    assert.match(res.body, /"code":"bad_person"/);
  }
});
