import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, simulate, rankPeople } from '../index.js';
import { scenarioHeadline, lastMissedDueDate, SCORE_HELP } from '../headline.js';

const g = generateDemoCompany();

test('headline numbers are exactly the engine summary for the top person', () => {
  const top = rankPeople(g)[0];
  const r = simulate(g, { remove: { type: 'person', id: top.personId } });
  const h = scenarioHeadline(r);
  const s = r.summary;
  assert.ok(h.startsWith(`Losing ${r.meta.scenario.label} `), h);
  assert.ok(h.includes(`stalls ${s.stalled} items`), h);
  assert.ok(h.includes(`delays ${s.delayed}`), h);
  assert.ok(h.includes(`${s.atRisk} miss their due date by ${lastMissedDueDate(r)}`), h);
  // the date is the latest due date among the items that miss theirs
  const dates = r.affected.filter(a => a.atRisk).map(a => a.dueDate);
  assert.equal(lastMissedDueDate(r), dates.sort().at(-1));
});

test('team scenarios read naturally', () => {
  const team = g.teams[0];
  const r = simulate(g, { remove: { type: 'team', id: team.id } });
  assert.ok(scenarioHeadline(r).startsWith(`Losing team ${team.name} `));
});

const fake = (summary, affected = []) => ({ summary, affected, meta: { scenario: { label: 'Ana' } } });

test('no effect says so, with no invented numbers', () => {
  assert.equal(scenarioHeadline(fake({ stalled: 0, delayed: 0, atRisk: 0 })), 'Losing Ana stalls nothing and delays nothing.');
});

test('singulars, delay-only, and no due-date clause without misses', () => {
  assert.equal(scenarioHeadline(fake({ stalled: 1, delayed: 0, atRisk: 0 })), 'Losing Ana stalls 1 item.');
  assert.equal(scenarioHeadline(fake({ stalled: 0, delayed: 2, atRisk: 0 })), 'Losing Ana delays 2 items.');
  assert.equal(
    scenarioHeadline(fake({ stalled: 0, delayed: 1, atRisk: 1 }, [{ atRisk: true, dueDate: '2027-01-05' }])),
    'Losing Ana delays 1 item; 1 misses its due date by 2027-01-05.',
  );
});

test('score help explains both numbers in one line each', () => {
  for (const k of ['resilience', 'impact']) {
    assert.ok(SCORE_HELP[k].length > 40 && !SCORE_HELP[k].includes('\n'), k);
  }
});
