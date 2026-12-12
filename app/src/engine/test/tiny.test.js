// Tiny graphs whose expected results were computed by hand (working shown in comments).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, indexGraph, resolveConfig, computeCriticality, resilience } from '../index.js';

const P = (id) => ({ id, name: id.toUpperCase(), teamId: null, vendorId: null });
const W = (id, priority, dueDate, remainingDays, status = 'todo') => ({ id, key: id.toUpperCase(), title: id, project: 'T', priority, status, dueDate, remainingDays });
let n = 0;
const E = (type, from, to, weight = 1) => ({ id: `e${String(++n).padStart(3, '0')}`, type, from, to, weight });
const G = (people, workItems, edges, docs = []) => ({ meta: { version: 1, source: 'synthetic', asOf: '2027-01-01' }, people, teams: [], vendors: [], workItems, docs, edges });

// Chain: w1 -> w2 -> w3 (blocks). a is the only contributor of w1; b of w2 and w3.
function chain() {
  n = 0;
  return G([P('a'), P('b')], [
    W('w1', 'High', '2027-01-06', 2), // due in 5 days
    W('w2', 'Medium', '2027-01-11', 4), // due in 10
    W('w3', 'Low', '2027-01-31', 1), // due in 30
  ], [E('assignee', 'a', 'w1'), E('assignee', 'b', 'w2'), E('assignee', 'b', 'w3'), E('blocks', 'w1', 'w2'), E('blocks', 'w2', 'w3')]);
}
const row = (r, id) => r.affected.find(a => a.id === id);

test('criticality by hand: priority + urgency + 0.5 x open dependents', () => {
  const idx = indexGraph(chain(), resolveConfig());
  const c = computeCriticality(idx);
  assert.equal(c.get('w1').score, 4 + 2 + 0.5 * 2); // High, due in 5 (<=14), 2 dependents
  assert.equal(c.get('w2').score, 3 + 2 + 0.5 * 1); // Medium, due in 10, 1 dependent
  assert.equal(c.get('w3').score, 2 + 1 + 0); // Low, due in 30 (<=30)
});

test('resilience by hand', () => {
  const idx = indexGraph(chain(), resolveConfig());
  // w1 sole (a), backup b via w2 -> 0.5; w2 sole (b), backup a via w1 -> 0.5; w3 sole (b), neighbour w2 only has b -> 1
  // 100 * (1 - (7*0.5 + 5.5*0.5 + 3*1) / 15.5) = 100 * (1 - 9.25/15.5) = 40.32 -> 40
  assert.equal(resilience(idx).score, 40);
});

test('sole holder WITH a backup: ramp-up delay, propagates downstream, due dates compared', () => {
  const r = simulate(chain(), { remove: { type: 'person', id: 'a' } });
  const w1 = row(r, 'w1');
  assert.equal(w1.state, 'delayed');
  assert.equal(w1.delayDays, 5); // rampUpDays
  assert.deepEqual(w1.backups.map(b => b.personId), ['b']);
  assert.equal(w1.atRisk, true); // 2 remaining + 5 = 7 > 5 days to due
  assert.equal(w1.lateByDays, 2);
  assert.equal(w1.slipDate, '2027-01-06');
  assert.equal(w1.slipsOnDay, 5);
  const w2 = row(r, 'w2');
  assert.equal(w2.delayDays, 5); // inherits, slack 0
  assert.equal(w2.atRisk, false); // 4 + 5 = 9 <= 10
  assert.equal(w2.projectedFinish, '2027-01-10');
  assert.deepEqual(w2.reasons[0].path, ['w2', 'w1', 'a']);
  assert.equal(row(r, 'w3').delayDays, 5);
  assert.equal(r.summary.atRisk, 1);
  // impact = 100 * sum(c * min(1, 5/30)) / sum(c) = 100/6 = 16.67 -> 16.7
  assert.equal(r.summary.impactScore, 16.7);
});

test('sole holder WITHOUT a backup: stalls on day 0 and everything downstream stalls', () => {
  n = 0;
  const g = G([P('a'), P('b')], [W('w1', 'High', '2027-01-06', 2), W('w2', 'Medium', '2027-01-11', 4)],
    [E('assignee', 'a', 'w1'), E('blocks', 'w1', 'w2'), E('assignee', 'a', 'w2')]);
  const r = simulate(g, { remove: { type: 'person', id: 'a' } });
  for (const id of ['w1', 'w2']) {
    const x = row(r, id);
    assert.equal(x.state, 'stalled');
    assert.equal(x.stalledFromDay, 0);
    assert.equal(x.delayDays, null);
    assert.equal(x.atRisk, true);
  }
  assert.equal(row(r, 'w1').slipsOnDay, 5);
  assert.equal(r.summary.impactScore, 100);
});

test('dependency slack absorbs upstream delay', () => {
  const r = simulate(chain(), { remove: { type: 'person', id: 'a' }, config: { dependencySlackDays: 2 } });
  assert.equal(row(r, 'w1').delayDays, 5);
  assert.equal(row(r, 'w2').delayDays, 3);
  assert.equal(row(r, 'w3').delayDays, 1);
});

test('orphaned doc: linked work loses docLossDays, or docRampUpDays when a sibling-doc author exists', () => {
  n = 0;
  const people = [P('a'), P('b'), P('c')];
  const work = [W('w', 'Medium', '2027-01-21', 3)];
  const base = [E('assignee', 'b', 'w'), E('author', 'a', 'd1'), E('linked', 'w', 'd1')];
  const r1 = simulate(G(people, work, base, [{ id: 'd1', title: 'Runbook', space: 'T' }]), { remove: { type: 'person', id: 'a' } });
  assert.equal(row(r1, 'd1').state, 'orphaned-doc');
  assert.equal(row(r1, 'w').delayDays, 5);
  assert.deepEqual(row(r1, 'w').reasons[0].path, ['w', 'd1', 'a']);
  const r2 = simulate(G(people, work, [...base, E('author', 'c', 'd2'), E('linked', 'w', 'd2')], [{ id: 'd1', title: 'Runbook', space: 'T' }, { id: 'd2', title: 'Notes', space: 'T' }]), { remove: { type: 'person', id: 'a' } });
  assert.deepEqual(row(r2, 'd1').backups.map(b => b.personId), ['c']);
  assert.equal(row(r2, 'w').delayDays, 2);
});

test('shared knowledge: losing one of two contributors weakens but does not delay (knowledgeLossDays = 0)', () => {
  n = 0;
  const g = G([P('a'), P('b')], [W('w', 'High', '2027-01-03', 2)], [E('assignee', 'a', 'w'), E('commenter', 'b', 'w', 2)]);
  const r = simulate(g, { remove: { type: 'person', id: 'a' } });
  assert.equal(row(r, 'w').state, 'weakened');
  assert.equal(row(r, 'w').delayDays, 0);
  assert.equal(r.summary.impactScore, 0);
  // with knowledgeLossDays = 7, a holds 5/7 of the knowledge: round(7 * 5/7) = 5 days
  const r2 = simulate(g, { remove: { type: 'person', id: 'a' }, config: { knowledgeLossDays: 7 } });
  assert.equal(row(r2, 'w').delayDays, 5);
});

test('dependency cycles terminate', () => {
  n = 0;
  const g = G([P('a'), P('b')], [W('w1', 'High', null, 1), W('w2', 'High', null, 1)],
    [E('assignee', 'a', 'w1'), E('assignee', 'b', 'w2'), E('blocks', 'w1', 'w2'), E('blocks', 'w2', 'w1')]);
  const r = simulate(g, { remove: { type: 'person', id: 'a' } });
  assert.equal(row(r, 'w1').delayDays, 5);
  assert.equal(row(r, 'w2').delayDays, 5);
});

test('finished work never slips', () => {
  n = 0;
  const g = G([P('a')], [W('w', 'High', '2026-12-01', 0, 'done')], [E('assignee', 'a', 'w')]);
  assert.equal(simulate(g, { remove: { type: 'person', id: 'a' } }).affected.length, 0);
});
