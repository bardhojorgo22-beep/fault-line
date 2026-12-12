// healing.js (Jira writes) against a scripted Jira: only proposed handovers, permission checked as the user,
// labelled and unassigned, and removal deletes exactly the recorded tasks that still carry the label.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { backend, memoryKvs, installForge } from './fakes.js';
import { generateDemoCompany, rankPeople, healingPlan, SYN_LABEL } from '../engine/index.js';

const demo = generateDemoCompany();
const graph = { ...demo, workItems: demo.workItems.map((w, i) => ({ ...w, key: w.key || `HWDS-${500 + i}`, project: 'HWDS', synthetic: true })) };
const top = rankPeople(graph)[0];
const plan = healingPlan(graph, top.personId);
const proposed = plan.items.filter(i => i.backup && i.kind === 'work');

const be = backend();
const store = memoryKvs();
installForge(be, store);
mock.module(new URL('../service.js', import.meta.url).href, { namedExports: { loadGraph: async () => ({ graph }) } });
const { healCreate, healRemove, healCount, HealError, HEAL_LABEL } = await import('../healing.js');

let canCreate = true;
let next = 900;
const labels = new Map(); // created key -> labels (what Jira would hold)
be.on('GET', '/rest/api/3/mypermissions', () => [200, { permissions: { CREATE_ISSUES: { havePermission: canCreate } } }]);
be.on('GET', '/rest/api/3/project/HWDS', () => [200, { issueTypes: [{ id: '1', name: 'Epic', subtask: false }, { id: '2', name: 'Task', subtask: false }, { id: '3', name: 'Sub-task', subtask: true }] }]);
be.on('POST', '/rest/api/3/issue', ({ body }) => { const key = `HWDS-${++next}`; labels.set(key, body.fields.labels); return [201, { id: String(next), key }]; });
be.on('POST', '/rest/api/3/issueLink', () => [201, '']);
be.on('GET', /^\/rest\/api\/3\/issue\/HWDS-\d+\?fields=labels/, ({ url }) => {
  const key = url.pathname.split('/').pop();
  return labels.has(key) ? [200, { key, fields: { labels: labels.get(key) } }] : [404, { errorMessages: ['gone'] }];
});
be.on('DELETE', /^\/rest\/api\/3\/issue\/HWDS-\d+$/, ({ url }) => { labels.delete(url.pathname.split('/').pop()); return [204, '']; });

const writes = () => be.calls.filter(c => c.method !== 'GET');

test('fixture: the top person has proposed handovers with backups', () => {
  assert.ok(proposed.length >= 2, `need at least 2 proposed handovers, got ${proposed.length}`);
});

test('no confirmation, no user, or nothing selected: refused before any Jira call', async () => {
  await assert.rejects(healCreate({ personId: top.personId, handovers: [{ itemId: proposed[0].id, backupId: proposed[0].backup.personId }] }, 'acc'), HealError);
  await assert.rejects(healCreate({ personId: top.personId, handovers: [{ itemId: proposed[0].id, backupId: proposed[0].backup.personId }], confirm: true }, null), /No signed-in user/);
  await assert.rejects(healCreate({ personId: top.personId, handovers: [], confirm: true }, 'acc'), /No handovers selected/);
  await assert.rejects(healRemove({}), /Not confirmed/);
  assert.equal(be.calls.length, 0);
});

test('a handover the engine did not propose (wrong item or wrong backup) is never created', async () => {
  const wrongBackup = graph.people.find(p => p.id !== proposed[0].backup.personId && p.id !== top.personId).id;
  const r = await healCreate({ personId: top.personId, confirm: true, handovers: [
    { itemId: proposed[0].id, backupId: wrongBackup },
    { itemId: 'w-does-not-exist', backupId: proposed[0].backup.personId },
  ] }, 'acc');
  assert.deepEqual(r.results.map(x => [x.ok, x.error]), [[false, 'not a proposed handover'], [false, 'not a proposed handover']]);
  assert.equal(writes().length, 0);
});

test('without CREATE_ISSUES (checked AS THE USER) nothing is created', async () => {
  be.calls.length = 0; canCreate = false;
  const r = await healCreate({ personId: top.personId, confirm: true, handovers: [{ itemId: proposed[0].id, backupId: proposed[0].backup.personId }] }, 'acc');
  assert.equal(r.created, 0);
  assert.match(r.results[0].error, /cannot create work items in HWDS/);
  const perm = be.calls.find(c => c.url.pathname === '/rest/api/3/mypermissions');
  assert.equal(perm.as, 'user');
  assert.equal(perm.url.searchParams.get('permissions'), 'CREATE_ISSUES');
  assert.equal(writes().length, 0);
  canCreate = true;
});

test('approved handovers: one labelled, unassigned Task each, linked "Relates", recorded for removal', async () => {
  be.calls.length = 0;
  const pick = proposed.slice(0, 2).map(i => ({ itemId: i.id, backupId: i.backup.personId }));
  const r = await healCreate({ personId: top.personId, confirm: true, handovers: pick }, 'acc');
  assert.equal(r.created, 2);
  const creates = be.calls.filter(c => c.method === 'POST' && c.url.pathname === '/rest/api/3/issue');
  assert.equal(creates.length, 2);
  for (const c of creates) {
    assert.equal(c.as, 'app');
    assert.deepEqual(c.body.fields.labels, [HEAL_LABEL, SYN_LABEL]);
    assert.equal(c.body.fields.issuetype.id, '2', 'uses the Task type');
    assert.equal('assignee' in c.body.fields, false, 'nobody is assigned');
    assert.match(c.body.fields.summary, /^Handover: [A-Z]+-\d+ from .+ to .+/);
    assert.equal(c.body.fields.project.key, 'HWDS');
    assert.match(JSON.stringify(c.body.fields.description), /HEURISTIC/);
    assert.match(JSON.stringify(c.body.fields.description), /SYNTHETIC/);
  }
  const links = be.calls.filter(c => c.url.pathname === '/rest/api/3/issueLink');
  assert.deepEqual(links.map(l => l.body.type.name), ['Relates', 'Relates']);
  assert.deepEqual(store.store.get('heal:created'), r.results.map(x => x.created));
  assert.deepEqual(await healCount(), { created: 2 });
});

test('at most 12 handovers per call', async () => {
  be.calls.length = 0;
  const many = Array.from({ length: 20 }, () => ({ itemId: 'w-nope', backupId: 'x' }));
  const r = await healCreate({ personId: top.personId, confirm: true, handovers: many }, 'acc');
  assert.equal(r.results.length, 12);
});

test('removal: deletes only recorded tasks that still carry the label; a task whose label a person removed is kept', async () => {
  const [a, b] = store.store.get('heal:created');
  labels.set(b, ['someone-relabelled-it']);
  store.store.set('heal:created', [a, b, 'HWDS-1']); // HWDS-1: recorded but already gone in Jira
  be.calls.length = 0;
  const r = await healRemove({ confirm: true });
  assert.deepEqual(r, { deleted: 1, kept: 1, alreadyGone: 1, remaining: 0 });
  const deletes = be.calls.filter(c => c.method === 'DELETE').map(c => c.url.pathname);
  assert.deepEqual(deletes, [`/rest/api/3/issue/${a}`]);
  assert.deepEqual(store.store.get('heal:created'), [b]);
  assert.ok(labels.has(b), 'the relabelled task still exists');
});
