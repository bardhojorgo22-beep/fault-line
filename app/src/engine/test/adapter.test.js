// The live adapter turns real Jira/Confluence REST shapes (as seen in spike S5) into the same graph shape.
// Fixture values are invented; field names follow the Jira REST v3 and Confluence REST v2 responses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromAtlassian, validateGraph, simulate } from '../index.js';

const u = (accountId, displayName) => ({ accountId, displayName });
const fixture = {
  asOf: '2027-01-01',
  issues: [
    { id: '10001', key: 'KAN-1', fields: { summary: 'Upgrade broker', project: { key: 'KAN' }, status: { statusCategory: { key: 'indeterminate' } }, priority: { name: 'High' }, duedate: '2027-01-05', assignee: u('acc-a', 'Ana'), reporter: u('acc-a', 'Ana'), timetracking: { remainingEstimateSeconds: 57600 }, comment: { comments: [{ author: u('acc-a', 'Ana') }] }, issuelinks: [{ type: { name: 'Blocks' }, outwardIssue: { id: '10002', key: 'KAN-2' } }] } },
    { id: '10002', key: 'KAN-2', fields: { summary: 'Rebalance topics', project: { key: 'KAN' }, status: { statusCategory: { key: 'new' } }, priority: { name: 'Medium' }, duedate: null, assignee: u('acc-b', 'Ben'), reporter: u('acc-a', 'Ana'), comment: { comments: [] }, issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { id: '10001', key: 'KAN-1' } }, { type: { name: 'Relates' }, outwardIssue: { id: '99999', key: 'OTHER-1' } }] } },
    { id: '10003', key: 'KAN-3', fields: { summary: 'Old task', project: { key: 'KAN' }, status: { statusCategory: { key: 'done' } }, priority: { name: 'Low' }, assignee: null, reporter: u('acc-b', 'Ben'), comment: { comments: [{ author: u('acc-c', 'Cy') }, { author: u('acc-c', 'Cy') }] }, issuelinks: [] } },
  ],
  remoteLinks: { 10001: [{ globalId: 'appId=abc&pageId=555', object: { url: 'https://example.invalid/wiki/pages/viewpage.action?pageId=555' } }] },
  pages: [{ id: '555', title: 'Broker runbook', spaceId: '77', authorId: 'acc-a', version: { authorId: 'acc-a' } }],
  pageVersions: { 555: [{ authorId: 'acc-a' }, { authorId: 'acc-a' }] },
  pageComments: { 555: [] },
  spaces: [{ id: '77', key: 'OPS', name: 'Ops' }],
  teams: [{ id: 'team-1', name: 'Infra', members: ['acc-a', 'acc-b'] }],
};

test('adapter builds a valid graph with the expected entities and edges', () => {
  const g = fromAtlassian(fixture);
  assert.deepEqual(validateGraph(g), { ok: true, errors: [] });
  assert.equal(g.meta.source, 'live');
  assert.deepEqual(g.people.map(p => p.name), ['Ana', 'Ben', 'Cy']);
  assert.deepEqual(g.workItems.map(w => [w.key, w.status, w.remainingDays]), [['KAN-1', 'in_progress', 2], ['KAN-2', 'todo', 3], ['KAN-3', 'done', 0]]);
  const has = (type, from, to) => g.edges.some(e => e.type === type && e.from === from && e.to === to);
  assert.ok(has('blocks', 'w-10001', 'w-10002'));
  assert.equal(g.edges.filter(e => e.type === 'blocks').length, 1, 'the inward and outward views of one link make one edge');
  assert.ok(!g.edges.some(e => e.to === 'w-99999'), 'links to issues outside the fetched set are dropped');
  assert.ok(has('linked', 'w-10001', 'd-555'));
  assert.ok(has('author', 'p-acc-a', 'd-555'));
  assert.equal(g.edges.find(e => e.type === 'commenter' && e.to === 'w-10003').weight, 2, 'repeat comments add weight');
  assert.equal(g.people.find(p => p.name === 'Ana').teamId, 't-team-1');
  assert.equal(g.docs[0].space, 'OPS');
});

test('the engine runs unchanged on adapter output', () => {
  const r = simulate(fromAtlassian(fixture), { remove: { type: 'person', id: 'p-acc-a' } });
  const k1 = r.affected.find(a => a.name === 'KAN-1');
  assert.equal(k1.state, 'delayed'); // Ben, on the blocked KAN-2, is a backup candidate
  assert.equal(k1.atRisk, true); // 2 days left + 5 ramp-up > 4 days to due
  assert.equal(r.affected.find(a => a.id === 'd-555').state, 'orphaned-doc');
  assert.equal(r.summary.resilienceBefore >= 0, true);
});

test('app and bot accounts are never counted as knowledge holders', () => {
  const g = fromAtlassian({
    asOf: '2027-01-01',
    issues: [{ id: '1', key: 'X-1', fields: { summary: 's', status: { statusCategory: { key: 'new' } }, assignee: { accountId: 'human', displayName: 'Hu', accountType: 'atlassian' }, reporter: { accountId: 'bot', displayName: 'Automation', accountType: 'app' }, comment: { comments: [] }, issuelinks: [] } }],
  });
  assert.deepEqual(g.people.map(p => p.id), ['p-human']);
  assert.ok(!g.edges.some(e => e.from === 'p-bot'));
});

test('adapter rejects bad input', () => {
  assert.throws(() => fromAtlassian({ issues: [] }), /asOf/);
  assert.throws(() => fromAtlassian({ asOf: '2027-01-01' }), /issues/);
});
