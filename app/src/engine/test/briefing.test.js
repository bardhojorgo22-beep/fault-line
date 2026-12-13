// The Briefing (engine/briefing.js): every number it shows is the engine's own output for that scenario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, simulate, rankPeople, briefing, storySentence, rowLine, indexGraph, resolveConfig, ORG_NAME } from '../index.js';

const graph = generateDemoCompany();
const b = briefing(graph);
const nums = s => (s.match(/\d+/g) || []).map(Number);
// Independent ranking: simulate every person, most work items affected first, ties by weighted impact, then id.
const aff = s => s.stalled + s.delayed;
const expectedOrder = graph.people.map(p => ({ id: p.id, s: simulate(graph, { remove: { type: 'person', id: p.id } }).summary }))
  .filter(x => aff(x.s) > 0)
  .sort((a, b) => aff(b.s) - aff(a.s) || b.s.impactScore - a.s.impactScore || (a.id < b.id ? -1 : 1));

test('order and numbers agree: rows are ranked by work items affected, and the story is about row 1', () => {
  assert.equal(b.top.id, expectedOrder[0].id);
  assert.equal(b.rows[0].id, b.top.id, 'the story\'s person is row 1');
  const people = b.rows.filter(r => r.type === 'person');
  for (let i = 1; i < people.length; i++) {
    const [p, q] = [people[i - 1], people[i]];
    assert.ok(p.affected > q.affected || (p.affected === q.affected && p.s.impactScore >= q.s.impactScore), `${p.label} (${p.affected}) before ${q.label} (${q.affected})`);
  }
});

test('where the weighted impact ranks differently, the page still follows the number it shows (see PLAN)', () => {
  const byImpact = rankPeople(graph).filter(p => p.impactScore > 0).slice(0, 5).map(p => p.personId);
  const shown = b.rows.filter(r => r.type === 'person').map(r => r.id);
  // On the demo company the two orders differ (e.g. Aisha Bello: 4 items but impact 1.8; Sven Aalto: 13 items, impact 1.3).
  assert.notDeepEqual(shown, byImpact);
  assert.equal(shown[0], byImpact[0], 'both orders agree on the top person');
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
  const expected = `If ${b.top.label} is out, ${s.stalled} work items stall, ${s.delayed} are delayed, and ${s.atRisk} miss their due date, the first on ${first}. ${x} of those have only ever been touched by ${b.top.label}.`;
  assert.equal(b.story, expected);
  assert.ok(s.stalled > 0 && s.delayed > 0 && s.atRisk > 0 && x > 0, 'the demo exercises every clause');
});

test('rows: top 5 people by work items affected plus the worst team or vendor, each number equal to its own scenario', () => {
  assert.equal(b.rows.filter(r => r.type === 'person').length, 5);
  assert.deepEqual(b.rows.filter(r => r.type === 'person').map(r => r.id), expectedOrder.slice(0, 5).map(x => x.id));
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
    assert.equal(r.bar, Math.round((20 * aff(s)) / Math.max(...b.rows.map(x => x.affected))) * 5, 'the bar is the number shown');
  }
  // The worst group really is the worst of all teams and vendors.
  const all = [...graph.teams.map(t => ({ type: 'team', id: t.id })), ...(graph.vendors || []).map(v => ({ type: 'vendor', id: v.id }))]
    .map(g => ({ ...g, n: aff(simulate(graph, { remove: g }).summary) }));
  assert.equal(groups[0].affected, Math.max(...all.map(g => g.n)));
  assert.equal(groups[0].label, 'Team Platform (whole team)', 'capitalised as on the page');
});

test('clauses with a zero or missing number are left out, never guessed', () => {
  const sc = { type: 'person', label: 'A' };
  assert.equal(storySentence(sc, { stalled: 0, delayed: 0, atRisk: 0 }), 'If A is out, no work item stalls or slips.');
  assert.equal(storySentence(sc, { stalled: 0, delayed: 3, atRisk: 0, noOtherContributor: 0 }), 'If A is out, 3 work items are delayed.');
  assert.equal(storySentence(sc, { stalled: 1, delayed: 0, atRisk: 1, firstMissedDue: null }), 'If A is out, 1 work item stalls and 1 misses its due date.');
  assert.equal(storySentence({ type: 'team', label: 'team X' }, { stalled: 2, delayed: 0, atRisk: 0, noOtherContributor: 1 }), 'If team X is unavailable, 2 work items stall. 1 of those has only ever been touched by people in team X.');
  assert.equal(rowLine('person', { stalled: 0, delayed: 0, orphanedDocs: 0 }), 'nothing stalls or slips');
  assert.equal(rowLine('team', { stalled: 2, delayed: 0, orphanedDocs: 1 }), 'stalls 2; only people on 1 page');
});

test('the why line is one short line; the detail names only what the adapter actually reads', () => {
  assert.match(b.why, /not from an org chart/);
  assert.ok(b.why.length <= 120, `one line: ${b.why.length} chars`);
  assert.match(b.whyDetail, /assignees, reporters and commenters/);
  assert.match(b.whyDetail, /authors and editors of pages/);
});

test('demo names only: every person named in the briefing is a demo person', () => {
  const names = new Set(graph.people.map(p => p.name));
  for (const r of b.rows.filter(r => r.type === 'person')) assert.ok(names.has(r.label));
  assert.ok(b.story.includes(b.top.label) && names.has(b.top.label));
  assert.ok(ORG_NAME);
});
