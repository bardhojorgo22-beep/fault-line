import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, seedPlan, fromAtlassian, simulate, validateGraph, rankPeople, SYN_LABEL, SYN_PROP, ORG_NAME, DEMO_AS_OF, addDays } from '../index.js';

const demo = generateDemoCompany();

// Fake what Jira/Confluence would return after the plan is executed: every issue's REAL assignee and
// reporter is the installer (whoever pressed "Load demo data"); the simulated people live in the property.
function roundTrip(plan, { today, dropPriority = false, keepLabel = true } = {}) {
  const installer = { accountId: 'installer-1', accountType: 'atlassian', displayName: 'The Installer' };
  const idOf = new Map(plan.issues.map((x, i) => [x.ref, String(10000 + i)]));
  const issues = plan.issues.map((x, i) => ({
    id: idOf.get(x.ref), key: `HW-${i + 1}`,
    fields: {
      summary: x.summary, labels: keepLabel ? x.labels : [], duedate: x.duedate, project: { key: 'HW' },
      priority: dropPriority ? { name: 'Medium' } : { name: x.priority },
      status: { statusCategory: { key: 'new' } }, // the workflow may not let us transition: status comes from the property
      assignee: installer, reporter: installer, comment: { comments: [] }, issuelinks: [],
    },
    properties: { [SYN_PROP]: x.property },
  }));
  const byRef = new Map(plan.issues.map((x, i) => [x.ref, issues[i]]));
  for (const l of plan.links) {
    const a = byRef.get(l.from), b = byRef.get(l.to);
    const type = { name: l.type === 'blocks' ? 'Blocks' : 'Relates' };
    a.fields.issuelinks.push({ type, outwardIssue: { id: b.id } });
    b.fields.issuelinks.push({ type, inwardIssue: { id: a.id } });
  }
  const pages = plan.docs.map((d, i) => ({ id: String(500 + i), title: d.title, spaceId: 's1', authorId: installer.accountId }));
  const pageProps = Object.fromEntries(plan.docs.map((d, i) => [pages[i].id, d.property]));
  const remoteLinks = {};
  plan.docs.forEach((d, i) => d.links.forEach(k => {
    (remoteLinks[byRef.get(k).id] ||= []).push({ object: { url: `https://example.atlassian.net/wiki/spaces/HW/pages/${pages[i].id}` } });
  }));
  return fromAtlassian({ asOf: today, issues, pages, pageProps, remoteLinks, spaces: [{ id: 's1', key: 'HW' }] });
}

test('seed plan: one issue per demo work item, all labelled synthetic, property carries the fictional owners', () => {
  const plan = seedPlan(demo, { today: DEMO_AS_OF });
  assert.equal(plan.issues.length, demo.workItems.length);
  assert.equal(plan.docs.length, demo.docs.length);
  for (const x of plan.issues) {
    assert.ok(x.labels.includes(SYN_LABEL));
    assert.equal(x.property.org, ORG_NAME);
    assert.match(x.description[0], /SYNTHETIC/);
  }
  const plat1 = plan.issues.find(x => x.ref === 'PLAT-1');
  assert.deepEqual(plat1.property.contributors.map(c => c.name).sort(), ['Priya Raman', 'Priya Raman', 'Priya Raman']);
  assert.ok(JSON.stringify(plat1.property).length < 32000, 'issue property limit is 32 KB');
});

test('seed round trip: the cascade from seeded Jira issues equals the in-memory demo (installer ignored)', () => {
  const g = roundTrip(seedPlan(demo, { today: DEMO_AS_OF }), { today: DEMO_AS_OF });
  assert.deepEqual(validateGraph(g).errors ?? validateGraph(g), validateGraph(demo).errors ?? validateGraph(demo));
  assert.ok(!g.people.some(p => p.accountId === 'installer-1'), 'the person who pressed the button is not a knowledge holder');
  assert.equal(g.people.length, demo.people.length);
  assert.equal(g.meta.syntheticItems, demo.workItems.length + demo.docs.length);
  const a = simulate(demo, { remove: { type: 'person', id: 'p-priya' } }).summary;
  const b = simulate(g, { remove: { type: 'person', id: 'p-syn-priya' } }).summary;
  assert.deepEqual(b, a);
  assert.equal(rankPeople(g)[0].name, 'Priya Raman');
});

test('seed round trip: dates shift with "today", the story stays the same', () => {
  const today = '2027-01-20';
  const plan = seedPlan(demo, { today });
  assert.equal(plan.shift, 37);
  const g = roundTrip(plan, { today });
  const a = simulate(demo, { remove: { type: 'person', id: 'p-priya' } }).summary;
  const b = simulate(g, { remove: { type: 'person', id: 'p-syn-priya' } }).summary;
  // Same story; the one date in the summary moves by the same shift as every other date.
  assert.deepEqual({ ...b, firstMissedDue: null }, { ...a, firstMissedDue: null });
  assert.equal(b.firstMissedDue, addDays(a.firstMissedDue, plan.shift));
});

test('without the label, the property is ignored (no one can fake synthetic owners on real work by label alone or property alone)', () => {
  const g = roundTrip(seedPlan(demo, { today: DEMO_AS_OF }), { today: DEMO_AS_OF, keepLabel: false });
  assert.ok(g.people.some(p => p.accountId === 'installer-1'));
  assert.ok(!g.people.some(p => p.synthetic && g.edges.some(e => e.from === p.id && g.workItems.some(w => w.id === e.to))));
});
