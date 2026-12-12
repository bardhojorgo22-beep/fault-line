import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, rankPeople, healingPlan, applyHealing, healingImpact, validateGraph } from '../index.js';

const demo = generateDemoCompany();
const top = rankPeople(demo)[0];

test('healingPlan lists the top person\'s sole critical items, most critical first, with backups where they exist', () => {
  const plan = healingPlan(demo, top.personId);
  assert.equal(plan.heuristic, true);
  assert.ok(plan.items.length > 0);
  for (let i = 1; i < plan.items.length; i++) assert.ok(plan.items[i - 1].criticality >= plan.items[i].criticality);
  for (const it of plan.items) if (it.backup) assert.notEqual(it.backup.personId, top.personId);
  const grouped = plan.byBackup.reduce((n, g) => n + g.itemIds.length, 0);
  assert.equal(grouped + plan.noBackup.length, plan.items.length);
});

test('applyHealing adds one modelled edge per distinct assignment and keeps the graph valid, input untouched', () => {
  const plan = healingPlan(demo, top.personId);
  const asg = plan.items.filter(i => i.backup).map(i => ({ itemId: i.id, backupId: i.backup.personId }));
  const healed = applyHealing(demo, [...asg, ...asg]);
  assert.equal(healed.edges.length, demo.edges.length + asg.length);
  assert.ok(validateGraph(healed).ok);
  assert.ok(!demo.edges.some(e => e.modelled));
  assert.throws(() => applyHealing(demo, [{ itemId: 'nope', backupId: asg[0]?.backupId || demo.people[0].id }]), /Unknown item/);
});

test('healingImpact: handovers never make things worse and improve resilience for the top person', () => {
  const plan = healingPlan(demo, top.personId);
  const asg = plan.items.filter(i => i.backup).map(i => ({ itemId: i.id, backupId: i.backup.personId }));
  const r = healingImpact(demo, top.personId, asg);
  assert.equal(r.before.impactScore, top.impactScore);
  assert.ok(r.after.resilience >= r.before.resilience);
  assert.ok(r.after.impactScore <= r.before.impactScore);
  assert.ok(r.after.stalled <= r.before.stalled);
  if (asg.length) assert.ok(r.after.resilience > r.before.resilience || r.after.impactScore < r.before.impactScore);
  console.log('[heal demo]', top.name, JSON.stringify({ items: plan.items.length, handovers: asg.length, noBackup: plan.noBackup.length, ...r }));
});
