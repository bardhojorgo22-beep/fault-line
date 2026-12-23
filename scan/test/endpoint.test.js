// The public endpoint and the GitHub client, with GitHub faked: nothing here uses the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/scan.js';
import { lsRefs } from '../gitclient.js';
import { pkt, FLUSH, concat } from '../pkt.js';
import { parseMailmap } from '../identity.js';

function call(url, method = 'GET') {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, write(s) { this.body += s; }, end(s = '') { this.body += s; }, on() {} };
  return handler({ url, method }, res).then(() => res);
}

async function withFetch(fake, run) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await run(); } finally { globalThis.fetch = real; }
}

test('bad input is refused before anything is fetched', async () => {
  await withFetch(() => assert.fail('must not fetch'), async () => {
    assert.equal((await call('/api/scan?repo=nonsense')).statusCode, 400);
    assert.equal((await call('/api/scan?repo=https://gitlab.com/a/b')).statusCode, 400);
    assert.equal((await call('/api/scan')).statusCode, 400);
    assert.equal((await call('/api/scan?repo=a/b', 'PUT')).statusCode, 405);
  });
});

test('a missing repository is streamed as an error, never cached', async () => {
  const res = await withFetch(async () => new Response('', { status: 404 }), () => call('/api/scan?repo=a/b'));
  const lines = res.body.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines[0].type, 'progress');
  assert.deepEqual([lines.at(-1).type, lines.at(-1).code], ['error', 'not_found']);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('one redirect inside github.com is followed; a redirect elsewhere is not', async () => {
  const sha = 'a'.repeat(40);
  const refs = () => new Response(concat([pkt(`${sha} HEAD symref-target:refs/heads/main\n`), FLUSH]));
  const asked = [];
  const renamed = async url => { asked.push(url); return asked.length === 1 ? new Response(null, { status: 301, headers: { location: 'https://github.com/new/name.git/git-upload-pack' } }) : refs(); };
  assert.deepEqual(await lsRefs({ owner: 'old', repo: 'name' }, { fetchImpl: renamed }), { head: sha, branch: 'main' });
  assert.equal(asked.length, 2);

  const elsewhere = async () => new Response(null, { status: 302, headers: { location: 'https://evil.test/x' } });
  await assert.rejects(lsRefs({ owner: 'a', repo: 'b' }, { fetchImpl: elsewhere }), { code: 'not_found' });
});

test('.mailmap forms', () => {
  const map = parseMailmap('Proper Name <new@x.test> <old@x.test> # comment\nOnly Name <n@x.test>\n<kept@x.test> <gone@x.test>\n');
  assert.deepEqual(map('whoever', 'OLD@x.test'), { name: 'Proper Name', email: 'new@x.test' });
  assert.deepEqual(map('nn', 'n@x.test'), { name: 'Only Name', email: 'n@x.test' });
  assert.deepEqual(map('Same', 'gone@x.test'), { name: 'Same', email: 'kept@x.test' });
});

test('the story sentence agrees with its numbers', async () => {
  const { effectsText } = await import('../../web/src/data/repo.js');
  assert.equal(effectsText(113, 33), '113 files stall and 33 slow down');
  assert.equal(effectsText(0, 1), '1 file slows down');
  assert.equal(effectsText(1, 1), '1 file stalls and 1 slows down');
  assert.equal(effectsText(0, 5), '5 files slow down');
  assert.equal(effectsText(0, 0), 'no file stalls or slows');
});

test('an SSH remote names the same repository, and only GitHub’s', async () => {
  const { parseRepo } = await import('../repo-url.js');
  for (const s of ['git@github.com:octo/open.git', 'git@github.com:octo/open', 'ssh://git@github.com/octo/open.git']) assert.deepEqual(parseRepo(s), { owner: 'octo', repo: 'open' }, s);
  for (const s of ['git@gitlab.com:octo/open.git', 'git@github.com.evil.test:octo/open', 'someone@github.com:octo/open', 'git@github.com:../x']) assert.equal(parseRepo(s), null, s);
});
