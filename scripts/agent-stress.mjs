// Hostile and edge requests against a running copy of the site. No case here reaches the model, so it costs no quota.
//   node scripts/agent-stress.mjs http://localhost:4317          everything (uses the hourly allowance)
//   node scripts/agent-stress.mjs https://… --safe               only requests that are refused before a run starts
import { createHash } from 'node:crypto';

const base = process.argv[2] || 'http://localhost:4317';
const safe = process.argv.includes('--safe');
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got === undefined ? '' : `  [${got}]`}`); };

const json = { 'Content-Type': 'application/json', Origin: new URL(base).origin };
const call = async (path, init = {}) => {
  const started = Date.now();
  try {
    const res = await fetch(base + path, { ...init, signal: AbortSignal.timeout(150_000) });
    const text = await res.text();
    return { status: res.status, text, ms: Date.now() - started, headers: res.headers };
  } catch (e) { // a dropped connection is a finding, not the end of the test
    return { status: 0, text: String(e.cause?.code || e.message), ms: Date.now() - started, headers: new Headers() };
  }
};
const post = (body, headers = json) => call('/api/agent', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

const zeroBits = buf => { let n = 0; for (const b of buf) { if (b === 0) { n += 8; continue; } return n + Math.clz32(b) - 24; } return n; };
async function ticket() {
  const s = JSON.parse((await call('/api/agent')).text);
  let n = 0; while (zeroBits(createHash('sha256').update(`${s.ticket}:${n}`).digest()) < s.difficulty) n++;
  return { ticket: s.ticket, solution: String(n) };
}
const run = async (repo, person, proof) => post({ repo, person, ...(proof || await ticket()) });
const lastEvent = text => { try { return JSON.parse(text.trim().split('\n').at(-1)); } catch { return {}; } };

// Refused before anything starts.
const good = { repo: 'pallets/markupsafe', person: 'c1' };
for (const [name, send, status] of [
  ['wrong method', () => call('/api/agent', { method: 'DELETE', headers: json }), 405],
  ['no Origin', () => post(good, { 'Content-Type': 'application/json' }), 403],
  ['another site’s Origin', () => post(good, { ...json, Origin: 'https://evil.example' }), 403],
  ['form post', () => post('repo=a/b', { ...json, 'Content-Type': 'application/x-www-form-urlencoded' }), 400],
  ['broken JSON', () => post('{"repo":'), 400],
  ['JSON that is not an object', () => post('[1,2,3]'), 400],
  ['200 kB body', () => post({ ...good, pad: 'x'.repeat(200_000) }), 'refused'],
  ['path traversal', () => post({ repo: '../../etc/passwd', person: 'c1' }), 400],
  ['another host', () => post({ repo: 'https://gitlab.com/a/b', person: 'c1' }), 400],
  ['shell characters', () => post({ repo: 'a/b;rm -rf /', person: 'c1' }), 400],
  ['very long name', () => post({ repo: `${'a'.repeat(300)}/b`, person: 'c1' }), 400],
  ['bad contributor id', () => post({ repo: 'a/b', person: '1 OR 1=1' }), 400],
  ['no ticket', () => post(good), 403],
  ['forged ticket', () => post({ ...good, ticket: `${Date.now() + 60_000}.abc.def`, solution: '1' }), 403],
  ['follow-up without a token', () => post({ follow: 'careful' }), 400],
  ['forged follow-up token', () => post({ follow: 'careful', token: `${Buffer.from('{"r":"a/b","p":"c1","t":9e15}').toString('base64url')}.abc` }), 400],
]) {
  const r = await send();
  check(name, status === 'refused' ? r.status >= 400 && r.status < 500 : r.status === status, r.status);
}
const t = await ticket();
check('real ticket, wrong proof', (await post({ ...good, ticket: t.ticket, solution: 'abc' })).status === 403);
const get = await call('/api/agent');
check('GET is not cached and shows no secret', get.headers.get('cache-control') === 'no-store' && !/AIza|sentry\.io|SESSION/.test(get.text));
check('tunnel: another site', (await call('/api/tunnel', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: 'x' })).status === 403);
check('tunnel: junk', (await call('/api/tunnel', { method: 'POST', headers: { Origin: json.Origin }, body: 'not an envelope' })).status === 400);

if (!safe) {
  // These start runs: one at a time, four an hour.
  const first = await ticket();
  const big = run('torvalds/linux', 'c1', first); // far too big: must end in a message, not a crash or a hang
  await new Promise(r => setTimeout(r, 400));
  const second = await run('pallets/markupsafe', 'c1');
  check('a second run while one is going', second.status === 429 && /busy/.test(second.text), second.status);
  const huge = await big;
  const h = lastEvent(huge.text);
  check('a huge repository ends in a message', huge.status === 200 && h.type === 'error', `${h.code}: ${h.message} after ${huge.ms} ms`);
  check('a used ticket', (await run('pallets/markupsafe', 'c1', first)).status === 403);
  const gone = lastEvent((await run('octocat/no-such-repository-here', 'c1')).text);
  check('missing or private repository', gone.type === 'error' && /not found|private/i.test(gone.message), gone.message);
  const who = lastEvent((await run('pallets/markupsafe', 'c99999')).text);
  check('contributor that does not exist', who.code === 'bad_person', who.message);
  await run('octocat/no-such-repository-either', 'c1');
  const fifth = await run('pallets/markupsafe', 'c1');
  check('a fifth run within the hour', fifth.status === 429 && /hour/.test(fifth.text), fifth.status);
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
