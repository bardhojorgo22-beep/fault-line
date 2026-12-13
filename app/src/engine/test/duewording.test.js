// Jarvis 2026-12-13: the agent turned "(day 10)" into "a 10-day slip". The action text now says what it means.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dueRiskText } from '../duewording.js';
import { simulate, generateDemoCompany } from '../index.js';

test('stalled item: due date, days after the absence starts, and that it does not finish', () => {
  const t = dueRiskText({ atRisk: true, slipDate: '2026-12-24', slipsOnDay: 10, lateByDays: null });
  assert.equal(t, 'misses its due date of 2026-12-24 (due 10 days after the absence starts; it is stalled, so it does not finish by then without a backup)');
  assert.doesNotMatch(t, /\(day \d+/);
});

test('delayed item says how late it finishes; singular days; already due', () => {
  assert.equal(dueRiskText({ atRisk: true, slipDate: '2027-01-05', slipsOnDay: 1, lateByDays: 1 }),
    'misses its due date of 2027-01-05 (due 1 day after the absence starts; it finishes about 1 day late)');
  assert.match(dueRiskText({ atRisk: true, slipDate: '2026-12-14', slipsOnDay: 0, lateByDays: null }), /already due when the absence starts/);
  assert.equal(dueRiskText({ atRisk: false }), '');
});

test('demo: PAY-11 when Priya Raman is out reads in plain words', () => {
  const g = generateDemoCompany();
  const priya = g.people.find(p => p.name === 'Priya Raman');
  const r = simulate(g, { remove: { type: 'person', id: priya.id } });
  const pay11 = g.workItems.find(w => w.key === 'PAY-11');
  const a = r.affected.find(x => x.id === pay11.id);
  assert.ok(a?.atRisk, 'PAY-11 is at risk in the demo');
  assert.match(dueRiskText(a), /^misses its due date of \d{4}-\d{2}-\d{2} \(due \d+ days after the absence starts; it is stalled/);
});
