// The Rovo agent's find-fragile-spots answer and the page's Briefing come from the same module, with the same numbers.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, briefing, PLAIN } from '../engine/index.js';

const graph = generateDemoCompany();
mock.module(new URL('../service.js', import.meta.url).href, {
  namedExports: { loadGraph: async () => ({ dataset: 'demo', graph, notes: [] }), UserFacingError: class extends Error {} },
});
mock.module(new URL('../graphwrite.js', import.meta.url).href, { namedExports: { publishFindings: async () => ({}) } });
const { findFragileSpotsAction } = await import('../actions.js');

test('find-fragile-spots leads with the page\'s story and lists the page\'s rows with the same numbers', async () => {
  const page = briefing(graph);
  const out = await findFragileSpotsAction({ dataset: 'demo' }, {});
  assert.ok(!out.error, out.error);
  const lines = out.text.split('\n');
  const i = lines.indexOf(page.story);
  assert.ok(i >= 0, 'the story sentence appears word for word');
  assert.equal(lines[i + 1], `${page.why} ${page.whyDetail}`);
  for (const [n, r] of page.rows.entries()) {
    assert.ok(lines.includes(`${n + 1}. ${r.label}: ${r.line} (${r.affected} ${PLAIN.affected}).`), r.label);
  }
  assert.equal(out.data.story, page.story);
  // Team label capitalised exactly as on the page (engine/briefing.js displayLabel feeds both).
  assert.ok(lines.some(l => l.startsWith('6. Team Platform (whole team): ')), 'agent says "Team Platform (whole team)"');
  assert.ok(!out.text.includes('team Platform:'));
  // No impact score in the ranked rows: it can disagree with the order the rows are in.
  assert.ok(!lines.some(l => /^\d+\. .*impact/i.test(l)), 'no "impact" in the ranked rows');
  assert.deepEqual(out.data.briefing.map(r => [r.label, r.stalled, r.delayed, r.atRisk, r.affected]), page.rows.map(r => [r.label, r.s.stalled, r.s.delayed, r.s.atRisk, r.affected]));
});
