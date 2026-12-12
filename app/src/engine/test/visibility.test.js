// Permission filtering: two users, one restricted item, a reason chain that crosses the boundary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, validateGraph } from '../index.js';
import { visibleSubgraph, visibleWorkFor, findingAudience } from '../visibility.js';

// r (restricted) blocks p (public). Alice owns both alone. Bob can see p only. Cy owns q, linked doc d.
function site() {
  let n = 0;
  const E = (type, from, to) => ({ id: `e${++n}`, type, from, to, weight: 1 });
  return {
    meta: { version: 1, source: 'live', asOf: '2027-01-01' },
    people: [{ id: 'p-alice', name: 'Alice', accountId: 'alice' }, { id: 'p-bob', name: 'Bob', accountId: 'bob' }, { id: 'p-cy', name: 'Cy', accountId: 'cy' }].map(p => ({ teamId: null, vendorId: null, ...p })),
    teams: [], vendors: [],
    workItems: [
      { id: 'w-r', key: 'SEC-1', title: 'Secret merger work', project: 'SEC', priority: 'High', status: 'todo', dueDate: '2027-01-05', remainingDays: 2 },
      { id: 'w-p', key: 'PUB-1', title: 'Public launch', project: 'PUB', priority: 'High', status: 'todo', dueDate: '2027-01-08', remainingDays: 2 },
      { id: 'w-q', key: 'PUB-2', title: 'Docs refresh', project: 'PUB', priority: 'Low', status: 'todo', dueDate: null, remainingDays: 1 },
    ],
    docs: [{ id: 'd-1', title: 'Merger plan', space: 'SEC' }],
    edges: [E('assignee', 'p-alice', 'w-r'), E('assignee', 'p-cy', 'w-p'), E('blocks', 'w-r', 'w-p'), E('assignee', 'p-cy', 'w-q'), E('author', 'p-alice', 'd-1'), E('linked', 'w-r', 'd-1')],
  };
}
const acl = { users: ['alice', 'bob', 'cy'], issues: { 'w-r': [0], 'w-p': [0, 1, 2], 'w-q': [0, 1, 2] } };
const textOf = r => JSON.stringify(r);

test('visibleWorkFor: per-user sets from access lists; unknown lists and unknown users see nothing', () => {
  assert.deepEqual([...visibleWorkFor(acl, 'alice')].sort(), ['w-p', 'w-q', 'w-r']);
  assert.deepEqual([...visibleWorkFor(acl, 'bob')].sort(), ['w-p', 'w-q']);
  assert.equal(visibleWorkFor(acl, 'mallory').size, 0);
  assert.equal(visibleWorkFor(acl, undefined).size, 0);
  assert.equal(visibleWorkFor({ users: ['bob'], issues: { 'w-x': 'unknown' } }, 'bob').size, 0);
});

test('two users, same question: the restricted item, its doc and its chain exist only for the user who may see them', () => {
  const g = site();
  const forAlice = visibleSubgraph(g, { work: visibleWorkFor(acl, 'alice'), docs: new Set(['d-1']) });
  const forBob = visibleSubgraph(g, { work: visibleWorkFor(acl, 'bob'), docs: new Set() });
  assert.deepEqual(validateGraph(forBob), { ok: true, errors: [] });
  const ra = simulate(forAlice, { remove: { type: 'person', id: 'p-alice' } });
  assert.ok(textOf(ra).includes('SEC-1'));
  assert.equal(ra.affected.find(a => a.id === 'w-p').reasons[0].path.join('>'), 'w-p>w-r>p-alice'); // chain crosses into SEC-1
  // Bob: Alice touches nothing he can see, so she is not even in his graph.
  assert.ok(!forBob.people.some(p => p.id === 'p-alice'));
  assert.throws(() => simulate(forBob, { remove: { type: 'person', id: 'p-alice' } }), /Unknown person/);
  const rb = simulate(forBob, { remove: { type: 'person', id: 'p-cy' } });
  for (const secret of ['SEC-1', 'Secret merger', 'Merger plan', 'w-r', 'd-1']) assert.ok(!textOf(rb).includes(secret), `Bob's answer leaks ${secret}`);
  assert.ok(!textOf(forBob).includes('Secret merger') && !textOf(forBob).includes('Merger plan'));
});

test('finding audience is the intersection of every work item the finding mentions', () => {
  const g = site();
  const r = simulate(visibleSubgraph(g, { work: visibleWorkFor(acl, 'alice'), docs: new Set(['d-1']) }), { remove: { type: 'person', id: 'p-alice' } });
  const pRow = r.affected.find(a => a.id === 'w-p'); // public item whose chain mentions SEC-1
  assert.deepEqual(findingAudience(acl, pRow, g), ['alice']);
  const rRow = r.affected.find(a => a.id === 'w-r');
  assert.deepEqual(findingAudience(acl, rRow, g), ['alice']);
  assert.deepEqual(findingAudience({ users: ['alice'], issues: { 'w-r': 'unknown' } }, rRow, g), []); // unknown list: publish to nobody
});
