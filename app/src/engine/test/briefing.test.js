// The Briefing (engine/briefing.js): every number it shows is the engine's own output for that scenario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, simulate, rankPeople, briefing, storySentence, rowLine, indexGraph, resolveConfig, ORG_NAME } from '../index.js';

const graph = generateDemoCompany();
const b = briefing(graph);
const nums = s => (s.match(/\d+/g) || []).map(Number);

test('the top person is the engine\'s top-ranked person', () => {
  assert.equal(b.top.id, rankPeople(graph).filter(p => p.impactScore > 0)[0].personId);
});

test('every number in the story equals the engine output for that person', () => {
  const r = simulate(graph, { remove: { type: 'person', id: b.top.id } });
  const s = r.summary;
  // firstMissedDue: recomputed independently from the affected rows.
  const first = r.affected.filter(a => a.atRisk).map(a => a.dueDate).sort()[0];
  assert.equal(s.firstMissedDue, first);
  // noOtherContributor: recomputed independently from the contributors of each stalled/delayed work item.
  const idx = indexGraph(graph, resolveConfig());
  const gone = new Set(r.meta.scenario.removedPeople.map(p => p.id));
  const x = r.affected.filter(a => a.kind === 'work' && (a.state === 'stalled' || a.state === 'delayed'))
    .filter(a => { const cs = idx.contributorsOf(a.id); return cs.length && cs.every(c => gone.has(c.personId)); }).length;
  assert.equal(s.noOtherContributor, x);
  const expected = `If ${b.top.label} is out, ${s.stalled} work items stall, ${s.delayed} are delayed, and ${s.atRisk} miss their due date, the first on ${first}. ${x} of those have no one else who has worked on them.`;
  assert.equal(b.story, expected);
  assert.ok(s.stalled > 0 && s.delayed > 0 && s.atRisk > 0 && x > 0, 'the demo exercises every clause');
});

test('rows: top 5 people by impact plus the worst team or vendor, each number equal to its own scenario', () => {
  assert.equal(b.rows.filter(r => r.type === 'person').length, 5);
  assert.deepEqual(b.rows.filter(r => r.type === 'person').map(r => r.id), rankPeople(graph).filter(p => p.impactScore > 0).slice(0, 5).map(p => p.personId));
  const groups = b.rows.filter(r => r.type !== 'person');
  assert.equal(groups.length, 1);
  for (const r of b.rows) {
    const s = simulate(graph, { remove: { type: r.type, id: r.id } }).summary;
    assert.deepEqual(r.s, s);
    assert.equal(r.affected, s.stalled + s.delayed);
    assert.equal(r.line, rowLine(r.type, s));
    const expect = [s.stalled || null, s.delayed || null, s.orphanedDocs || null].filter(v => v != null);
    assert.deepEqual(nums(r.line), expect, `${r.label}: "${r.line}"`);
    assert.ok(r.bar >= 0 && r.bar <= 100 && r.bar % 5 === 0);
    assert.equal(r.bar, Math.round((20 * s.impactScore) / Math.max(...b.rows.map(x => x.s.impactScore))) * 5, 'the bar follows the ranking');
  }
  // The worst group really is the worst of all teams and vendors.
  const all = [...graph.teams.map(t => ({ type: 'team', id: t.id })), ...(graph.vendors || []).map(v => ({ type: 'vendor', id: v.id }))]
    .map(g => ({ ...g, i: simulate(graph, { remove: g }).summary.impactScore }));
  assert.equal(groups[0].s.impactScore, Math.max(...all.map(g => g.i)));
});

test('clauses with a zero or missing number are left out, never guessed', () => {
  const sc = { type: 'person', label: 'A' };
  assert.equal(storySentence(sc, { stalled: 0, delayed: 0, atRisk: 0 }), 'If A is out, no work item stalls or slips.');
  assert.equal(storySentence(sc, { stalled: 0, delayed: 3, atRisk: 0, noOtherContributor: 0 }), 'If A is out, 3 work items are delayed.');
  assert.equal(storySentence(sc, { stalled: 1, delayed: 0, atRisk: 1, firstMissedDue: null }), 'If A is out, 1 work item stalls and 1 misses its due date.');
  assert.equal(storySentence({ type: 'team', label: 'team X' }, { stalled: 2, delayed: 0, atRisk: 0, noOtherContributor: 1 }), 'If team X is unavailable, 2 work items stall. 1 of those has no one else who has worked on it.');
  assert.equal(rowLine('person', { stalled: 0, delayed: 0, orphanedDocs: 0 }), 'nothing stalls or slips');
  assert.equal(rowLine('team', { stalled: 2, delayed: 0, orphanedDocs: 1 }), 'stalls 2; only people on 1 page');
});

test('the why line names only what the adapter actually reads', () => {
  assert.match(b.why, /assignees, reporters and commenters/);
  assert.match(b.why, /authors and editors of pages/);
  assert.match(b.why, /not from an org chart/);
});

test('demo names only: every person named in the briefing is a demo person', () => {
  const names = new Set(graph.people.map(p => p.name));
  for (const r of b.rows.filter(r => r.type === 'person')) assert.ok(names.has(r.label));
  assert.ok(b.story.includes(b.top.label) && names.has(b.top.label));
  assert.ok(ORG_NAME);
});
