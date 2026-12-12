import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany } from '../index.js';

// Polish item 4: demo-company mode must never show real account names. The demo graph is built only from the seed,
// so no person in it may carry an Atlassian account id (that is how real people enter a graph, via the adapter).
test('demo company people are all invented: no account ids, no "Former user"', () => {
  const g = generateDemoCompany();
  assert.ok(g.people.length > 10);
  for (const p of g.people) {
    assert.equal(p.accountId, undefined, p.id);
    assert.ok(!/former user/i.test(p.name), p.name);
  }
});
