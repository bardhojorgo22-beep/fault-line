// Properties that must hold on the full synthetic company, for every possible scenario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, validateGraph, simulate, rankPeople, toJSON, resolveConfig, indexGraph } from '../index.js';

const graph = generateDemoCompany();
const allScenarios = [
  ...graph.people.map(p => ({ type: 'person', id: p.id })),
  ...graph.teams.map(t => ({ type: 'team', id: t.id })),
  ...graph.vendors.map(v => ({ type: 'vendor', id: v.id })),
];

test('demo company: valid, labelled synthetic, about 25 people / 150 issues / 40 docs', () => {
  assert.deepEqual(validateGraph(graph), { ok: true, errors: [] });
  assert.equal(graph.meta.source, 'synthetic');
  assert.match(graph.meta.label, /SYNTHETIC/);
  assert.equal(graph.people.length, 25);
  assert.equal(graph.workItems.length, 150);
  assert.equal(graph.docs.length, 40);
});

test('determinism: same seed gives identical graph and identical simulation', () => {
  assert.deepEqual(generateDemoCompany(), graph);
  const a = JSON.stringify(toJSON(simulate(graph, { remove: { type: 'person', id: 'p-priya' } })));
  const b = JSON.stringify(toJSON(simulate(generateDemoCompany(), { remove: { type: 'person', id: 'p-priya' } })));
  assert.equal(a, b);
  assert.notDeepEqual(generateDemoCompany({ seed: 7 }), graph);
});

test('removing someone with no sole-held items changes nothing', () => {
  const idx = indexGraph(graph, resolveConfig());
  const holdsSomethingAlone = pid => [...idx.work.values()].some(w => w.status !== 'done' && idx.contributorsOf(w.id).length && idx.contributorsOf(w.id).every(c => c.personId === pid))
    || [...idx.docs.keys()].some(d => idx.contributorsOf(d).length && idx.contributorsOf(d).every(c => c.personId === pid));
  const quiet = graph.people.filter(p => !holdsSomethingAlone(p.id));
  assert.ok(quiet.length >= 3, `expected several people without sole-held items, got ${quiet.length}`);
  for (const p of quiet) {
    const s = simulate(graph, { remove: { type: 'person', id: p.id } }).summary;
    assert.deepEqual({ stalled: s.stalled, delayed: s.delayed, atRisk: s.atRisk, orphanedDocs: s.orphanedDocs, impactScore: s.impactScore },
      { stalled: 0, delayed: 0, atRisk: 0, orphanedDocs: 0, impactScore: 0 }, p.name);
  }
});

test('every reason chain starts at the affected item, follows real edges, and ends at a removed person', () => {
  const edgeById = new Map(graph.edges.map(e => [e.id, e]));
  let checked = 0;
  for (const remove of allScenarios) {
    const r = simulate(graph, { remove });
    const removed = new Set(r.meta.scenario.removedPeople.map(p => p.id));
    for (const a of r.affected) {
      assert.ok(a.reasons.length > 0, `${a.id} has no reasons`);
      for (const why of a.reasons) {
        assert.equal(why.path[0], a.id);
        assert.ok(removed.has(why.path.at(-1)), `${remove.id}: ${a.id} chain ends at ${why.path.at(-1)}`);
        assert.equal(why.edges.length, why.path.length - 1);
        why.edges.forEach((eid, i) => {
          const e = edgeById.get(eid);
          assert.ok(e, `unknown edge ${eid}`);
          const ends = new Set([e.from, e.to]);
          assert.ok(ends.has(why.path[i]) && ends.has(why.path[i + 1]), `${eid} does not connect ${why.path[i]} and ${why.path[i + 1]}`);
        });
        checked++;
      }
    }
  }
  assert.ok(checked > 100, `only ${checked} reasons checked`);
});

test('stalled items carry no delay number; every other delay is a non-negative number', () => {
  for (const remove of allScenarios) {
    for (const a of simulate(graph, { remove }).affected) {
      if (a.kind !== 'work') continue;
      if (a.state === 'stalled') assert.equal(a.delayDays, null);
      else assert.ok(a.delayDays >= 0);
    }
  }
});

test('the engine finds the hidden hero on its own: Priya ranks first by a wide margin', () => {
  const ranked = rankPeople(graph);
  assert.equal(ranked[0].personId, 'p-priya');
  assert.ok(ranked[0].impactScore > 3 * ranked[1].impactScore);
});

test('team and vendor scenarios remove every member', () => {
  const r = simulate(graph, { remove: { type: 'vendor', id: 'v-lumen' } });
  assert.deepEqual(r.meta.scenario.removedPeople.map(p => p.id), ['p-nadia', 'p-owen', 'p-victor']);
  assert.ok(r.summary.stalled + r.summary.delayed > 0);
});

test('config: unknown keys and wrong types are rejected', () => {
  assert.throws(() => resolveConfig({ rampUpDay: 3 }), /Unknown config key: rampUpDay/);
  assert.throws(() => resolveConfig({ rampUpDays: '3' }), /must be a number/);
  assert.equal(resolveConfig({ urgency: { soonDays: 7 } }).urgency.nearDays, 30);
});

test('results are JSON-safe', () => {
  const j = toJSON(simulate(graph, { remove: { type: 'person', id: 'p-priya' } }));
  const stalled = j.affected.find(a => a.state === 'stalled');
  assert.equal(stalled.reasons[0].days, 'stalled'); // Infinity is written as "stalled", never lost as null
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(j)));
});
