// Storage-read budget: how many bytes Fault Line reads from app storage (KVS) for one scan and one "This site" page
// load, on a scripted site the size of our dev site's cap (1000 work items, 23 people, 40 Confluence pages).
// Forge bills KVS reads by the size of the data returned; an empty read counts as 1 KB (Forge pricing page, read
// 2026-12-12). This test counts the same way. Set KVS_READS_REPORT=1 to print the numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backend, memoryKvs, installForge } from './fakes.js';

const be = backend();
const store = memoryKvs();
const meter = { bytes: 0, gets: 0, empty: 0 };
const rawGet = store.kvs.get;
store.kvs.get = async k => {
  const v = await rawGet(k);
  meter.gets++;
  if (v === undefined) { meter.empty++; meter.bytes += 1024; } else meter.bytes += Buffer.byteLength(JSON.stringify(v));
  return v;
};
installForge(be, store);
const { scanBegin, scanStep } = await import('../scanstep.js');
const { loadGraph, scanInfo, getSettings } = await import('../service.js');

// ---- a scripted site ----
const N = 1000, PEOPLE = 23, PAGES = 40;
const acc = i => `5b10a2844c20165700ede${String(i).padStart(3, '0')}`; // account-id shaped
const person = i => ({ accountId: acc(i), accountType: 'atlassian', displayName: `Person ${i}`, emailAddress: 'x', avatarUrls: {} });
const issue = i => ({
  id: String(10000 + i), key: `T-${i}`,
  fields: {
    summary: `Work item number ${i} with a realistic summary length`, labels: i % 3 ? [] : ['backend'], duedate: i % 4 ? null : '2027-02-01',
    project: { key: 'T', name: 'Team' }, status: { name: 'To Do', statusCategory: { key: i % 5 ? 'new' : 'indeterminate' } }, priority: { name: 'Medium' },
    assignee: person(i % PEOPLE), reporter: person((i + 7) % PEOPLE), timetracking: {},
    comment: { comments: [{ author: person((i + 3) % PEOPLE), body: 'long body' }, { author: person((i + 5) % PEOPLE), body: 'x' }] },
    issuelinks: i > 1 ? [{ type: { name: 'Blocks' }, outwardIssue: { id: String(10000 + i - 1) } }] : [],
  },
});
let served = 0;
be.on('POST', '/rest/api/3/search/approximate-count', () => [200, { count: N }]);
be.on('GET', '/rest/api/3/search/jql', () => {
  const issues = Array.from({ length: Math.min(100, N - served) }, () => issue(++served));
  return [200, { issues, ...(served < N ? { nextPageToken: `t${served}` } : {}) }];
});
be.on('GET', /\/rest\/api\/3\/issue\/\d+\/remotelink/, () => [200, []]);
be.on('GET', '/rest/api/3/user/permission/search', () => [200, Array.from({ length: PEOPLE }, (_, i) => person(i))]);
const pages = Array.from({ length: PAGES }, (_, i) => ({ id: String(900 + i), title: `Runbook ${i}`, spaceId: '1', authorId: acc(i % PEOPLE), version: { authorId: acc((i + 1) % PEOPLE) } }));
be.on('GET', '/wiki/api/v2/pages', () => [200, { results: pages }]);
be.on('GET', '/wiki/api/v2/spaces', () => [200, { results: [{ id: '1', key: 'ENG', name: 'Engineering' }] }]);
be.on('GET', /\/wiki\/api\/v2\/pages\/\d+\/versions/, ({ path }) => [200, { results: [0, 1, 2].map(k => ({ authorId: acc((Number(path.match(/pages\/(\d+)/)[1]) + k) % PEOPLE) })) }]);
be.on('GET', /\/wiki\/api\/v2\/pages\/\d+\/footer-comments/, () => [200, { results: [] }]);

const measure = async fn => { const b = { ...meter }; const r = await fn(); return { r, bytes: meter.bytes - b.bytes, gets: meter.gets - b.gets, empty: meter.empty - b.empty }; };
const report = {};

test('one full scan of 1000 work items, step by step', async () => {
  await scanBegin({ accountId: acc(1), via: 'harness' });
  const steps = [];
  for (let n = 0; n < 500; n++) {
    const { r, bytes } = await measure(() => scanStep(acc(1)));
    steps.push({ phase: r.phase, bytes });
    if (r.status !== 'running') { assert.equal(r.status, 'done'); break; }
  }
  const byPhase = {};
  for (const s of steps) { const p = (byPhase[s.phase] ||= { steps: 0, bytes: 0, max: 0 }); p.steps++; p.bytes += s.bytes; p.max = Math.max(p.max, s.bytes); }
  report.scan = { steps: steps.length, totalBytes: steps.reduce((a, s) => a + s.bytes, 0), byPhase };
});

test('one "This site" page load (bootstrap + graph) after the scan', async () => {
  // bootstrap before 2026-12-13 stage 4: settings (twice), scan info and the capability keys; now: settings only.
  const { capabilities } = await import('../capabilities.js');
  const bootOld = await measure(async () => { await getSettings(); await getSettings(); await scanInfo(); await capabilities(); });
  const boot = await measure(async () => { await getSettings(); });
  const first = await measure(() => loadGraph('site', { accountId: acc(1) }));
  const again = await measure(() => loadGraph('site', { accountId: acc(1) }));
  assert.equal(first.r.graph.workItems.length, N);
  report.pageLoad = { bootstrapBytesBefore: bootOld.bytes, bootstrapGetsBefore: bootOld.gets, bootstrapBytes: boot.bytes, bootstrapGets: boot.gets, graphBytes: first.bytes, graphGets: first.gets, repeatGraphBytes: again.bytes };
  const stored = [...store.store.entries()].filter(([k]) => k.startsWith('snapshot:')).reduce((a, [, v]) => a + Buffer.byteLength(JSON.stringify(v)), 0);
  report.snapshotStoredBytes = stored;
  if (process.env.KVS_READS_REPORT) console.log('KVS_READS', JSON.stringify(report));
});

// Budgets. Before the fix (2026-12-12): scan 4,486,439 bytes, graph load 876,872 bytes every time. After: scan 94,396,
// cold graph load 70,245, warm 191. Set ~25% above the
// measured "after" numbers so a regression fails loudly.
test('budgets: scan, cold graph load, warm graph load', () => {
  assert.ok(report.scan.totalBytes < 120_000, `scan read ${report.scan.totalBytes} bytes`);
  assert.ok(report.scan.byPhase['access lists'].max < 1_500, `an access-list step read ${report.scan.byPhase['access lists'].max} bytes`);
  assert.ok(report.pageLoad.graphBytes < 90_000, `a cold graph load read ${report.pageLoad.graphBytes} bytes`);
  assert.ok(report.pageLoad.repeatGraphBytes < 1_000, `a warm graph load read ${report.pageLoad.repeatGraphBytes} bytes`);
});

test('a new scan replaces the cached one; a snapshot saved before compression is still read', async () => {
  const { putChunked } = await import('../service.js');
  const before = (await loadGraph('site', { accountId: acc(1) })).scannedAt;
  // older format: plain JSON chunks, as written before this change
  const snap = { graph: { people: [], workItems: [], docs: [], edges: [], meta: {} }, acl: { users: [], issues: {} }, scannedAt: '2099-01-01T00:00:00.000Z' };
  store.store.set('snapshot:n', 1); store.store.set('snapshot:0', JSON.stringify(snap));
  store.store.set('snapshot:info', { scannedAt: snap.scannedAt });
  const after = await loadGraph('site', { accountId: acc(1) });
  assert.notEqual(after.scannedAt, before);
  assert.equal(after.scannedAt, snap.scannedAt);
  assert.equal(after.graph.workItems.length, 0);
  // and a compressed write of the same thing reads back identically
  await putChunked('snapshot', snap);
  assert.ok(String(store.store.get('snapshot:0')).startsWith('z1:'));
  assert.deepEqual((await loadGraph('site', { accountId: acc(1) })).graph.workItems, []);
});
