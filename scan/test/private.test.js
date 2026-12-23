// Signing in and scanning private repositories, with GitHub faked: nothing here uses the network, and every token,
// secret and repository name is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seal, unseal, challengeOf, SESSION, OAUTH } from '../../api/_lib/session.js';
import login from '../../api/auth/login.js';
import callback from '../../api/auth/callback.js';
import logout from '../../api/auth/logout.js';
import me from '../../api/me.js';
import repos from '../../api/repos.js';
import privateScan from '../../api/private-scan.js';
import publicScan from '../../api/scan.js';
import { pkt, FLUSH, concat } from '../pkt.js';
import { buildFixture, hasGit } from './fixture.js';

const SECRET = 'test-session-secret-test-session-secret';
const TOKEN = 'ghu_TestTokenTestTokenTestToken';
const APP = { GITHUB_APP_CLIENT_ID: 'Iv-test', GITHUB_APP_CLIENT_SECRET: 'client-secret-for-tests', GITHUB_APP_SLUG: 'fault-line-test', SESSION_SECRET: SECRET };
Object.assign(process.env, APP);

const later = () => Math.floor(Date.now() / 1000) + 600;
// One flipped bit, so the altered value is never the original by chance.
const tamper = value => { const bytes = Buffer.from(value, 'base64url'); bytes[bytes.length - 1] ^= 1; return bytes.toString('base64url'); };
const signedIn = (data = {}) => `${SESSION}=${seal(SESSION, { t: TOKEN, l: 'octo', x: later(), ...data }, SECRET)}`;

async function call(handler, { url = '/', method = 'GET', headers = {}, body } = {}) {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, write(s) { this.body += s; }, end(s = '') { this.body += s; }, on() {} };
  await handler({ url, method, headers: { host: 'site.test', ...headers }, body }, res);
  return res;
}
const post = (cookie, repo, extra = {}) => ({ method: 'POST', headers: { origin: 'https://site.test', 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra }, body: { repo } });
const cookiesOf = res => [res.headers['set-cookie'] || []].flat();
const lines = res => res.body.trim().split('\n').map(l => JSON.parse(l));

async function withFetch(fake, run) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await run(); } finally { globalThis.fetch = real; }
}
/** Runs `run` and fails if GitHub was asked anything. Counted, because the handlers catch whatever fetch throws. */
async function withoutGitHub(run) {
  let calls = 0;
  await withFetch(async () => { calls++; throw new Error('GitHub must not be asked'); }, run);
  assert.equal(calls, 0, 'GitHub must not be asked');
}

/** git over HTTPS: octo/open is public; octo/secret needs our token; anything else is not there for anyone. */
function gitHost({ head = 'a'.repeat(40), pack = null } = {}) {
  const asked = [];
  const fetch = async (url, init) => {
    const auth = init.headers.Authorization || null;
    asked.push({ url: String(url), auth });
    const mine = auth === `Basic ${Buffer.from(`x-access-token:${TOKEN}`).toString('base64')}`;
    const open = String(url).startsWith('https://github.com/octo/open.git/');
    const secret = String(url).startsWith('https://github.com/octo/secret.git/');
    if (!(open || (secret && mine))) return new Response('', { status: auth ? 404 : 401 });
    if (Buffer.from(init.body).includes('command=ls-refs')) return new Response(concat([pkt(`${head} HEAD symref-target:refs/heads/main\n`), FLUSH]));
    const parts = [pkt('packfile\n')];
    for (let i = 0; i < pack.length; i += 60000) parts.push(pkt(Buffer.concat([Buffer.from([1]), pack.subarray(i, i + 60000)])));
    return new Response(concat([...parts, FLUSH]));
  };
  return { fetch, asked };
}

test('not set up: sign-in is off and nothing private can be asked for', async () => {
  delete process.env.SESSION_SECRET;
  try {
    await withoutGitHub(async () => {
      assert.deepEqual(JSON.parse((await call(me)).body), { available: false });
      assert.equal((await call(login)).statusCode, 404);
      assert.equal((await call(privateScan, post(signedIn(), 'octo/secret'))).statusCode, 401);
    });
  } finally { process.env.SESSION_SECRET = SECRET; }
});

test('login: a state and a PKCE challenge, sealed in an HttpOnly Secure SameSite=Lax cookie', async () => {
  const res = await call(login, { url: '/api/auth/login?installation_id=7&setup_action=install' });
  assert.equal(res.statusCode, 302);
  const to = new URL(res.headers.location);
  assert.equal(to.origin + to.pathname, 'https://github.com/login/oauth/authorize');
  assert.deepEqual([...to.searchParams.keys()].sort(), ['client_id', 'code_challenge', 'code_challenge_method', 'state']);
  assert.ok(!res.headers.location.includes(APP.GITHUB_APP_CLIENT_SECRET));
  const [cookie] = cookiesOf(res);
  for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=600']) assert.ok(cookie.includes(part), part);
  assert.ok(cookie.startsWith(`${OAUTH}=`));
  const sealed = unseal(OAUTH, cookie.split(';')[0].slice(OAUTH.length + 1), SECRET);
  assert.equal(sealed.s, to.searchParams.get('state'));
  assert.equal(challengeOf(sealed.v), to.searchParams.get('code_challenge'));
  assert.equal(to.searchParams.get('code_challenge').length, 43);
});

test('callback: refused unless the state matches the one sealed in this browser', async () => {
  const good = seal(OAUTH, { s: 'the-state', v: 'v', x: later() }, SECRET);
  const cases = [
    ['no cookie', '?code=c&state=the-state', ''],
    ['wrong state', '?code=c&state=another', `${OAUTH}=${good}`],
    ['no state', '?code=c', `${OAUTH}=${good}`],
    ['altered cookie', '?code=c&state=the-state', `${OAUTH}=${tamper(good)}`],
    ['expired cookie', '?code=c&state=the-state', `${OAUTH}=${seal(OAUTH, { s: 'the-state', v: 'v', x: 1 }, SECRET)}`],
    ['sealed with another key', '?code=c&state=the-state', `${OAUTH}=${seal(OAUTH, { s: 'the-state', v: 'v', x: later() }, 'x'.repeat(40))}`],
    ['a session cookie passed off as a state cookie', '?code=c&state=the-state', `${OAUTH}=${seal(SESSION, { s: 'the-state', v: 'v', x: later() }, SECRET)}`],
  ];
  await withoutGitHub(async () => {
    for (const [name, query, cookie] of cases) {
      const res = await call(callback, { url: `/api/auth/callback${query}`, headers: { cookie } });
      assert.equal(res.headers.location, '/#/signin/failed', name);
      assert.ok(!cookiesOf(res).some(c => c.startsWith(`${SESSION}=`)), name);
    }
    const cancelled = await call(callback, { url: '/api/auth/callback?error=access_denied&state=the-state', headers: { cookie: `${OAUTH}=${good}` } });
    assert.equal(cancelled.headers.location, '/#/signin/cancelled');
  });
});

test('callback: the token goes into the sealed session cookie and nowhere else', async () => {
  const asked = [];
  const github = async (url, init) => {
    asked.push({ url: String(url), init });
    return String(url).endsWith('/access_token') ? Response.json({ access_token: TOKEN, expires_in: 28800 }) : Response.json({ login: 'octo' });
  };
  const state = `${OAUTH}=${seal(OAUTH, { s: 'the-state', v: 'the-verifier', x: later() }, SECRET)}`;
  const res = await withFetch(github, () => call(callback, { url: '/api/auth/callback?code=one-time&state=the-state', headers: { cookie: state } }));
  assert.equal(res.headers.location, '/#/yours');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(asked[0].url, 'https://github.com/login/oauth/access_token'); // nothing secret in the address
  assert.equal(asked[0].init.body.get('code_verifier'), 'the-verifier');
  const [session, cleared] = cookiesOf(res);
  for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=28800']) assert.ok(session.includes(part), part);
  assert.ok(cleared.startsWith(`${OAUTH}=;`) && cleared.includes('Max-Age=0'));
  assert.ok(!JSON.stringify(res.headers).includes(TOKEN) && !res.body.includes(TOKEN));
  assert.equal(unseal(SESSION, session.split(';')[0].slice(SESSION.length + 1), SECRET).t, TOKEN);
});

test('callback: a token that never expires is revoked and refused', async () => {
  const asked = [];
  const github = async (url, init) => { asked.push(`${init.method} ${url}`); return String(url).endsWith('/access_token') ? Response.json({ access_token: TOKEN }) : new Response(null, { status: 204 }); };
  const state = `${OAUTH}=${seal(OAUTH, { s: 's', v: 'v', x: later() }, SECRET)}`;
  const log = console.error; console.error = () => {};
  try {
    const res = await withFetch(github, () => call(callback, { url: '/api/auth/callback?code=c&state=s', headers: { cookie: state } }));
    assert.equal(res.headers.location, '/#/signin/failed');
    assert.ok(!cookiesOf(res).some(c => c.startsWith(`${SESSION}=`)));
    assert.equal(asked.at(-1), 'DELETE https://api.github.com/applications/Iv-test/token');
  } finally { console.error = log; }
});

test('callback: a wrong client secret is told apart from a bad code', async () => {
  const state = `${OAUTH}=${seal(OAUTH, { s: 's', v: 'v', x: later() }, SECRET)}`;
  const log = console.error; const logged = []; console.error = (...args) => logged.push(args.join(' '));
  try {
    for (const [answer, to] of [
      [() => Response.json({ error: 'incorrect_client_credentials' }), '/#/signin/setup'],
      [() => new Response('', { status: 404 }), '/#/signin/setup'],
      [() => Response.json({ error: 'bad_verification_code' }), '/#/signin/failed'],
      [() => Response.json({ error: 'not a code: ghu_x' }), '/#/signin/failed'],
    ]) {
      const res = await withFetch(async () => answer(), () => call(callback, { url: '/api/auth/callback?code=c&state=s', headers: { cookie: state } }));
      assert.equal(res.headers.location, to);
      assert.ok(!cookiesOf(res).some(c => c.startsWith(`${SESSION}=`)));
    }
  } finally { console.error = log; }
  assert.match(logged[0], /incorrect_client_credentials/);
  assert.ok(logged.every(line => !line.includes('ghu_')));
});

test('session cookie: me() trusts only an intact, current one, and never returns the token', async () => {
  const value = signedIn().slice(SESSION.length + 1);
  for (const cookie of ['', `${SESSION}=nonsense`, `${SESSION}=${tamper(value)}`, signedIn({ x: 1 }), signedIn({ t: 'bad token\n' })]) {
    assert.equal(JSON.parse((await call(me, { headers: { cookie } })).body).signedIn, false, cookie.slice(0, 40));
  }
  const res = await call(me, { headers: { cookie: signedIn() } });
  assert.deepEqual(JSON.parse(res.body), { available: true, signedIn: true, login: 'octo', installUrl: 'https://github.com/apps/fault-line-test/installations/new' });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('signed out, forged or expired: no private scan, and GitHub is never asked', async () => {
  await withoutGitHub(async () => {
    for (const cookie of [null, `${SESSION}=forged`, signedIn({ x: 1 })]) {
      const res = await call(privateScan, post(cookie, 'octo/secret'));
      assert.equal(res.statusCode, 401);
      assert.equal(JSON.parse(res.body).code, 'signin');
    }
    assert.equal((await call(repos)).statusCode, 401);
  });
});

test('a request from another site is refused even with a valid cookie', async () => {
  await withoutGitHub(async () => {
    assert.equal((await call(privateScan, post(signedIn(), 'octo/secret', { origin: 'https://evil.test' }))).statusCode, 403);
    assert.equal((await call(privateScan, { method: 'POST', headers: { cookie: signedIn(), 'content-type': 'application/json' }, body: { repo: 'octo/secret' } })).statusCode, 403);
    assert.equal((await call(privateScan, { method: 'GET', url: '/api/private-scan?repo=octo/secret', headers: { cookie: signedIn() } })).statusCode, 405);
  });
});

test('the public endpoint does not read cookies: a signed-in visitor cannot reach a private repository through it', async () => {
  const host = gitHost();
  const res = await withFetch(host.fetch, () => call(publicScan, { url: '/api/scan?repo=octo/secret', headers: { cookie: signedIn() } }));
  assert.equal(lines(res).at(-1).code, 'not_found');
  assert.ok(host.asked.length && host.asked.every(a => a.auth === null));
});

test('signed in without access to the repository: refused by GitHub, reported, nothing leaked', async () => {
  const host = gitHost();
  const res = await withFetch(host.fetch, () => call(privateScan, post(signedIn(), 'octo/not-shared')));
  assert.equal(lines(res).at(-1).code, 'no_access');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.ok(!res.body.includes(TOKEN));
  assert.ok(host.asked.every(a => a.url.startsWith('https://github.com/')));
});

test('signed in with access: the private repository is scanned, marked private and not cached', { skip: !hasGit() }, async () => {
  const { head, pack } = buildFixture();
  const host = gitHost({ head, pack });
  const res = await withFetch(host.fetch, () => call(privateScan, post(signedIn(), 'octo/secret')));
  const { type, result } = lines(res).at(-1);
  assert.equal(type, 'result');
  assert.equal(result.private, true);
  assert.ok(result.files.length > 40);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.ok(!res.body.includes(TOKEN) && !res.body.includes('@example'));
  assert.equal(host.asked[0].auth, null); // tried without the token first
  assert.ok(host.asked.slice(1).every(a => a.auth?.startsWith('Basic ')));
});

test('a public repository scanned while signed in gets no token', { skip: !hasGit() }, async () => {
  const { head, pack } = buildFixture();
  const host = gitHost({ head, pack });
  const res = await withFetch(host.fetch, () => call(privateScan, post(signedIn(), 'octo/open')));
  assert.equal(lines(res).at(-1).result.private, undefined);
  assert.ok(host.asked.every(a => a.auth === null));
});

test('a rate limit or outage on the token-free try is not a reason to use the token', async () => {
  const asked = [];
  const res = await withFetch(async (url, init) => { asked.push(init.headers.Authorization || null); return new Response('', { status: 429 }); },
    () => call(privateScan, post(signedIn(), 'octo/open')));
  assert.equal(lines(res).at(-1).code, 'rate_limited');
  assert.deepEqual(asked, [null]);
});

test('repositories: names and visibility only; a token GitHub rejects signs the visitor out', async () => {
  const github = async url => {
    if (String(url).includes('/repositories')) return Response.json({ repositories: [{ full_name: 'octo/secret', private: true, pushed_at: '2026-01-02', description: 'x', owner: { email: 'o@example.com' } }] });
    return Response.json({ installations: [{ id: 7 }] });
  };
  const res = await withFetch(github, () => call(repos, { headers: { cookie: signedIn() } }));
  assert.deepEqual(JSON.parse(res.body), { repos: [{ name: 'octo/secret', private: true }], truncated: false });
  assert.equal(res.headers['cache-control'], 'no-store');
  const rejected = await withFetch(async () => new Response('', { status: 401 }), () => call(repos, { headers: { cookie: signedIn() } }));
  assert.equal(rejected.statusCode, 401);
  assert.ok(cookiesOf(rejected)[0].includes('Max-Age=0'));
});

test('logout: revokes the token and drops the cookie; another site cannot do it', async () => {
  await withoutGitHub(async () => {
    const res = await call(logout, { method: 'POST', headers: { cookie: signedIn(), origin: 'https://evil.test' } });
    assert.equal(res.statusCode, 403);
    assert.equal(res.headers['set-cookie'], undefined);
  });
  const asked = [];
  const res = await withFetch(async (url, init) => { asked.push({ url: String(url), init }); return new Response(null, { status: 204 }); },
    () => call(logout, { method: 'POST', headers: { cookie: signedIn(), origin: 'https://site.test' } }));
  assert.equal(res.statusCode, 204);
  assert.ok(cookiesOf(res)[0].startsWith(`${SESSION}=;`));
  assert.equal(asked[0].url, 'https://api.github.com/applications/Iv-test/token');
  assert.equal(asked[0].init.method, 'DELETE');
  assert.equal(JSON.parse(asked[0].init.body).access_token, TOKEN);
});

test('failures are logged without tokens, codes or secrets', async () => {
  const logged = [];
  const log = console.error; console.error = (...args) => logged.push(args.join(' '));
  try {
    const state = `${OAUTH}=${seal(OAUTH, { s: 's', v: 'the-verifier', x: later() }, SECRET)}`;
    await withFetch(async () => { throw new TypeError(`failed with ${TOKEN} one-time-code`); }, async () => {
      await call(callback, { url: '/api/auth/callback?code=one-time-code&state=s', headers: { cookie: state } });
      await call(repos, { headers: { cookie: signedIn() } });
    });
  } finally { console.error = log; }
  assert.equal(logged.length, 2);
  for (const line of logged) for (const hidden of [TOKEN, 'one-time-code', 'the-verifier', APP.GITHUB_APP_CLIENT_SECRET]) assert.ok(!line.includes(hidden), line);
});

test('a public scan takes the name in the body, so it is not in the address the host logs', async () => {
  const scanHandler = (await import('../../api/scan.js')).default;
  const send = async (method, { url = '/api/scan', body, type = 'application/json' } = {}) => {
    const out = { status: 0, body: '' };
    const res = { setHeader: () => {}, writeHead: s => { out.status = s; }, write: c => { out.body += c; }, end: (c = '') => { out.body += c; }, set statusCode(s) { out.status = s; }, get statusCode() { return out.status; }, on: () => {} };
    await scanHandler({ method, url, headers: { 'content-type': type }, body }, res);
    return out;
  };
  for (const [name, got] of [
    ['not JSON', await send('POST', { body: 'repo=a/b', type: 'text/plain' })],
    ['broken JSON', await send('POST', { body: '{' })],
    ['no repository', await send('POST', { body: {} })],
    ['another host', await send('POST', { body: { repo: 'https://gitlab.com/a/b' } })],
    ['the address is ignored on a POST', await send('POST', { url: '/api/scan?repo=a/b', body: {} })],
    ['bad GET', await send('GET', { url: '/api/scan?repo=..' })],
  ]) assert.equal(got.status, 400, name);
  assert.equal((await send('PUT')).status, 405);
});
