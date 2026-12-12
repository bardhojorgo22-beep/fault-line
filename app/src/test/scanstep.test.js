// scanstep.js: the cap and the "N of M" counts against a scripted Jira with more work items than the cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backend, memoryKvs, installForge } from './fakes.js';
import { unpack } from '../packed.js';

const be = backend();
const store = memoryKvs();
installForge(be, store);
const { scanBegin, scanStep, scanStatus, SCAN_CAP } = await import('../scanstep.js');

let siteTotal = 48388;
let issueSeq = 0;
let pageSize = 100; // Jira may return fewer than maxResults per page
be.on('POST', '/rest/api/3/search/approximate-count', () => [200, { count: siteTotal }]);
be.on('GET', '/rest/api/3/search/jql', ({ url }) => {
  const remaining = siteTotal - issueSeq;
  const n = Math.min(pageSize, remaining);
  const issues = Array.from({ length: n }, () => { const i = ++issueSeq; return { id: String(10000 + i), key: `T-${i}`, fields: { summary: `item ${i}`, status: { statusCategory: { key: 'new' } }, project: { key: 'T' } } }; });
  return [200, { issues, ...(issueSeq < siteTotal ? { nextPageToken: `tok${issueSeq}` } : {}) }];
});

const workItemsPhase = async who => {
  const seen = [];
  for (let n = 0; n < 50; n++) {
    const j = await scanStep(who);
    seen.push(j);
    if (j.phase !== 'work items') break;
  }
  return seen;
};

test('a site bigger than the cap: exactly SCAN_CAP work items are read, then the scan moves on with a warning', async () => {
  const begun = await scanBegin({ accountId: 'acc-starter', via: 'page' });
  assert.equal(SCAN_CAP, 1000);
  assert.deepEqual([begun.done, begun.total, begun.cap, begun.siteTotal], [0, 1000, 1000, 48388]);
  const seen = await workItemsPhase('acc-starter');
  const searches = be.calls.filter(c => c.url.pathname === '/rest/api/3/search/jql');
  assert.equal(searches.length, 10, 'ten pages of 100, not one more');
  assert.equal(seen.at(-1).phase, 'page links');
  assert.equal(seen.at(-1).scanned, 1000);
  // progress "N of M" in the work-items phase went 200, 400, ... 1000 of 1000
  assert.deepEqual(seen.filter(j => j.phase === 'work items').map(j => `${j.done} of ${j.total}`), ['200 of 1000', '400 of 1000', '600 of 1000', '800 of 1000']);
  const job = store.store.get('scan:job');
  assert.equal(job.issues, 1000);
  assert.deepEqual(job.warnings, ['Only the 1000 most recently updated work items were scanned (of about 48388).']);
  // all 1000 stored, in 10 raw chunks of 100
  const stored = [...store.store.keys()].filter(k => k.startsWith('scan:raw:issues:'));
  assert.equal(stored.length, 10);
  assert.equal(stored.reduce((n, k) => n + unpack(store.store.get(k)).length, 0), 1000);
  // someone else sees only a percentage
  const other = await scanStatus('acc-other');
  assert.equal(other.mine, false);
  assert.equal('total' in other || 'scanned' in other || 'siteTotal' in other, false);
});

test('short pages (60): the cap is reached mid-step and no further page is requested', async () => {
  siteTotal = 48388; issueSeq = 0; pageSize = 60; be.calls.length = 0;
  for (const k of [...store.store.keys()]) if (k.startsWith('scan:raw:')) store.store.delete(k);
  await scanBegin({ accountId: 'acc-starter', force: true });
  const seen = await workItemsPhase('acc-starter');
  assert.equal(seen.at(-1).phase, 'page links');
  // 16 full pages = 960, the 17th page is cut to 40; an 18th request would be a cap bug.
  assert.equal(be.calls.filter(c => c.url.pathname === '/rest/api/3/search/jql').length, 17);
  const chunks = [...store.store.keys()].filter(k => k.startsWith('scan:raw:issues:')).map(k => unpack(store.store.get(k)).length);
  assert.equal(chunks.reduce((a, b) => a + b, 0), 1000);
  assert.equal(chunks.includes(0), false, 'no empty chunk after the cap');
  pageSize = 100;
});

test('a site smaller than the cap: all of it is read, M is the site total, no cap warning', async () => {
  siteTotal = 150; issueSeq = 0; be.calls.length = 0;
  const begun = await scanBegin({ accountId: 'acc-starter', force: true });
  assert.equal(begun.total, 150);
  const seen = await workItemsPhase('acc-starter');
  assert.equal(seen.at(-1).phase, 'page links');
  assert.equal(store.store.get('scan:job').issues, 150);
  assert.deepEqual(store.store.get('scan:job').warnings, []);
});

test('end to end with short pages: every work item gets its page links and access list exactly once, snapshot complete', async () => {
  siteTotal = 300; issueSeq = 0; pageSize = 60; be.calls.length = 0;
  for (const k of [...store.store.keys()]) if (k.startsWith('scan:raw:')) store.store.delete(k);
  be.on('GET', /^\/rest\/api\/3\/issue\/\d+\/remotelink$/, () => [200, []]);
  be.on('GET', '/rest/api/3/user/permission/search', () => [200, [{ accountId: 'acc-starter', accountType: 'atlassian' }]]);
  be.on('GET', /^\/wiki\/api\/v2\//, () => [404, '']);
  await scanBegin({ accountId: 'acc-starter', force: true });
  let j;
  for (let n = 0; n < 60 && j?.status !== 'done'; n++) j = await scanStep('acc-starter');
  assert.equal(j.status, 'done', `scan ended as ${j.status}: ${j.error}`);
  const linkIds = be.calls.filter(c => /\/remotelink$/.test(c.url.pathname)).map(c => c.url.pathname.split('/')[5]);
  const aclKeys = be.calls.filter(c => c.url.pathname === '/rest/api/3/user/permission/search').map(c => c.url.searchParams.get('issueKey'));
  assert.equal(new Set(linkIds).size, 300, 'page links read for every work item');
  assert.equal(linkIds.length, 300, 'and only once each');
  assert.equal(new Set(aclKeys).size, 300, 'access list read for every work item');
  assert.equal(aclKeys.length, 300);
  const info = store.store.get('snapshot:info');
  assert.equal(info.counts.workItems, 300);
  assert.equal(info.acl.unknown, 0);
  pageSize = 100;
});

test('the approximate count failing: M falls back to the cap', async () => {
  const saved = be.api.asApp;
  be.api.asApp = () => ({ requestJira: async () => ({ ok: false, status: 400, headers: { get: () => null }, text: async () => 'bad' }) });
  try {
    const begun = await scanBegin({ accountId: 'acc-starter', force: true });
    assert.deepEqual([begun.total, begun.siteTotal], [1000, null]);
  } finally { be.api.asApp = saved; }
});
