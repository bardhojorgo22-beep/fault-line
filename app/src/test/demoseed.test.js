// demoseed.js (Jira writes) against a scripted Jira: start refuses anything not confirmed or not allowed, every
// created item carries the synthetic label and property, and removal deletes only items still labelled.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { backend, memoryKvs, installForge } from './fakes.js';
import { SYN_LABEL, SYN_PROP, ORG_NAME } from '../engine/index.js';

const be = backend();
const store = memoryKvs();
installForge(be, store);
mock.module(new URL('../service.js', import.meta.url).href, { namedExports: { getSettings: async () => ({ siteUrl: 'https://site.invalid' }) } });
const { seedOptions, seedStart, seedStep, seedRemoveStart, SeedError } = await import('../demoseed.js');

// 60 creatable projects over two pages; OURS is on page 2. NOPE is not creatable.
const projects = Array.from({ length: 60 }, (_, i) => ({ id: String(100 + i), key: i === 55 ? 'OURS' : `P${i}`, name: i === 55 ? 'Tarnwick Labs demo (synthetic)' : `Project ${i}`, style: 'classic' }));
let canCreate = true;
let seq = 0;
const jira = new Map(); // key -> { id, labels, properties }
be.on('GET', '/rest/api/3/project/search', ({ url }) => {
  const start = Number(url.searchParams.get('startAt'));
  const values = projects.slice(start, start + 50);
  return [200, { values, isLast: start + 50 >= projects.length }];
});
be.on('GET', '/wiki/api/v2/spaces', () => [404, '']);
be.on('GET', '/rest/api/3/mypermissions', () => [200, { permissions: { CREATE_ISSUES: { havePermission: canCreate } } }]);
be.on('GET', /\/rest\/api\/3\/issue\/createmeta\/OURS\/issuetypes/, () => [200, { issueTypes: [{ id: '10', name: 'Task', subtask: false, hierarchyLevel: 0 }] }]);
be.on('GET', /\/rest\/api\/3\/priority\/search/, () => [200, { values: [{ id: '1', name: 'Highest' }, { id: '2', name: 'High' }, { id: '3', name: 'Medium' }, { id: '4', name: 'Low' }, { id: '5', name: 'Lowest' }] }]);
be.on('POST', '/rest/api/3/issue/bulk', ({ body }) => {
  const issues = body.issueUpdates.map(u => { const n = ++seq; const key = `OURS-${n}`; jira.set(key, { id: String(n), labels: u.fields.labels, properties: u.properties }); return { id: String(n), key }; });
  return [201, { issues, errors: [] }];
});

// Swappable so a later test can script refusals (the fake backend uses the first matching handler).
let deleteHandler = ({ url }) => {
  const id = url.pathname.split('/').pop();
  for (const [k, v] of jira) if (v.id === id) jira.delete(k);
  return [204, ''];
};

const confirmFor = async () => (await seedOptions()).counts.issues;

test('seedOptions: lists every page of creatable projects (as the user) and the exact counts', async () => {
  const o = await seedOptions();
  assert.equal(o.org, ORG_NAME);
  assert.equal(o.projects.length, 60);
  assert.ok(o.projects.some(p => p.key === 'OURS'));
  const listCalls = be.calls.filter(c => c.url.pathname === '/rest/api/3/project/search');
  assert.equal(listCalls.length, 2);
  assert.ok(listCalls.every(c => c.as === 'user' && c.url.searchParams.get('action') === 'create'));
  assert.equal(o.counts.issues, 150);
  assert.equal(o.label, SYN_LABEL);
});

test('seedStart refuses: no confirmation, wrong count, no project, a project not offered, no CREATE_ISSUES', async () => {
  const n = await confirmFor();
  be.calls.length = 0;
  await assert.rejects(seedStart({ projectKey: 'OURS', expectIssues: n }, 'acc'), /confirmation is missing/);
  await assert.rejects(seedStart({ projectKey: 'OURS', confirm: true, expectIssues: n + 1 }, 'acc'), /does not match/);
  await assert.rejects(seedStart({ projectKey: '', confirm: true, expectIssues: n }, 'acc'), /choose a project first/);
  await assert.rejects(seedStart({ projectKey: 'NOPE', confirm: true, expectIssues: n }, 'acc'), SeedError);
  canCreate = false;
  await assert.rejects(seedStart({ projectKey: 'OURS', confirm: true, expectIssues: n }, 'acc'), /cannot create work items/);
  canCreate = true;
  const perm = be.calls.filter(c => c.url.pathname === '/rest/api/3/mypermissions');
  assert.ok(perm.length >= 1 && perm.every(c => c.as === 'user' && c.url.searchParams.get('projectKey') === 'OURS'));
  assert.equal(be.calls.filter(c => c.method !== 'GET').length, 0, 'no writes');
  assert.equal(store.store.has('seed:job'), false);
});

test('a confirmed start in an allowed project records the job; the first step creates labelled items with the property', async () => {
  const n = await confirmFor();
  const j = await seedStart({ projectKey: 'OURS', confirm: true, expectIssues: n }, 'acc');
  assert.deepEqual([j.status, j.projectKey, j.projectName, j.org], ['running', 'OURS', 'Tarnwick Labs demo (synthetic)', ORG_NAME]);
  await assert.rejects(seedStart({ projectKey: 'OURS', confirm: true, expectIssues: n }, 'acc'), /already loaded/);
  be.calls.length = 0;
  const s = await seedStep();
  assert.equal(s.progress.issues.done, 30);
  const bulk = be.calls.find(c => c.url.pathname === '/rest/api/3/issue/bulk');
  assert.equal(bulk.as, 'app');
  for (const u of bulk.body.issueUpdates) {
    assert.ok(u.fields.labels.includes(SYN_LABEL));
    assert.equal(u.fields.project.id, '155');
    assert.equal('assignee' in u.fields, false, 'nobody is assigned');
    assert.equal(u.properties[0].key, SYN_PROP);
    assert.equal(u.properties[0].value.org, ORG_NAME);
  }
});

test('removal deletes only created items that still carry the label, and nothing else', async () => {
  // Cut the job down to the 30 created items, mark it done, and have a person relabel one of them.
  const job = store.store.get('seed:job');
  job.status = 'done'; job.spaceId = null;
  job.warnings.push('Link direction checked on X-1 -> X-2: reversed and fixed.');
  store.store.set('seed:job', job);
  const keys = Object.values(job.created).map(v => v.key);
  assert.equal(keys.length, 30);
  jira.get(keys[3]).labels = ['relabelled-by-a-person'];
  be.on('GET', '/rest/api/3/search/jql', ({ url }) => {
    const jql = url.searchParams.get('jql');
    assert.match(jql, new RegExp(`labels = "${SYN_LABEL}"`), 'the search itself filters on the label');
    const wanted = /key in \(([^)]*)\)/.exec(jql)[1].split(',');
    return [200, { issues: wanted.filter(k => jira.get(k)?.labels.includes(SYN_LABEL)).map(k => ({ key: k, fields: { labels: jira.get(k).labels } })) }];
  });
  be.on('DELETE', /^\/rest\/api\/3\/issue\/\d+\?deleteSubtasks=false$/, ctx => deleteHandler(ctx));
  await assert.rejects(seedRemoveStart({}), /confirmation is missing/);
  await seedRemoveStart({ confirm: true });
  be.calls.length = 0;
  let s;
  for (let i = 0; i < 5 && s?.status !== 'removed'; i++) s = await seedStep();
  assert.equal(s.status, 'removed');
  assert.equal(s.progress.removed, 29);
  assert.equal(s.progress.removedItems, 29, 'the result can say how many work items were deleted');
  assert.equal(s.progress.removedPages, 0);
  assert.ok(!s.warnings.some(w => /Link direction checked/.test(w)), 'seed-time notes are not repeated in the removal result');
  const deleted = be.calls.filter(c => c.method === 'DELETE');
  assert.equal(deleted.length, 29);
  assert.ok(deleted.every(c => c.as === 'app'));
  assert.deepEqual([...jira.keys()], [keys[3]], 'only the relabelled item is left');
  assert.ok(s.warnings.some(w => w.includes(keys[3]) && /no longer carries the synthetic label/.test(w)));
});

test('removal retries a refused delete: a temporary 403 leaves no warning, a lasting one is reported once', async () => {
  // Seen live on 2026-12-13: KAN-480 got a 403 once, was deleted on retry, and the result still said "was not deleted".
  const mk = n => ({ id: `9${n}`, key: `TMP-${n}` });
  const job = store.store.get('seed:job');
  Object.assign(job, { status: 'done', created: { a: mk(1), b: mk(2) }, pages: {}, parentPageId: null, spaceId: null, warnings: [] });
  store.store.set('seed:job', job);
  jira.set('TMP-1', { id: '91', labels: [SYN_LABEL] }); jira.set('TMP-2', { id: '92', labels: [SYN_LABEL] });
  let refusedOnce = false;
  deleteHandler = ({ url }) => {
    const id = url.pathname.split('/').pop();
    if (id === '91' && !refusedOnce) { refusedOnce = true; return [403, { message: 'Tenant is restricted: migration' }]; }
    if (id === '92') return [403, { message: 'forbidden' }];
    for (const [k, v] of jira) if (v.id === id) jira.delete(k);
    return [204, ''];
  };
  await seedRemoveStart({ confirm: true });
  let s;
  for (let i = 0; i < 10 && s?.status !== 'removed'; i++) s = await seedStep();
  assert.equal(s.status, 'removed', 'removal finishes even when one item keeps being refused');
  assert.equal(s.progress.removedItems, 1);
  assert.ok(!jira.has('TMP-1'), 'the item refused once is deleted on retry');
  assert.ok(!s.warnings.some(w => w.includes('TMP-1')), 'no stale warning for the item that was deleted');
  assert.equal(s.warnings.filter(w => w.includes('TMP-2') && /was not deleted \(403\)/.test(w)).length, 1);
});
