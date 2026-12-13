// Part B stage 3: "Play the failure". The counter is driven by the engine's cascade output and ends on its summary;
// the button plays the Briefing's top person (the same person as the story sentence).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateDemoCompany, resolveConfig, simulate, briefing } from '../engine/index.js';
import { PLAY, playPlan, counterAt, dayAt, playLabel, revealedAt } from '../../static/app/src/play.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const graph = generateDemoCompany();
const cfg = resolveConfig();
const brief = briefing(graph, { config: cfg });

test('the button names the Briefing top person, the same person as the story sentence', () => {
  assert.ok(brief.top && brief.top.type === 'person');
  const label = playLabel(brief);
  assert.equal(label, `Play the failure: what if ${brief.top.label} leaves?`);
  assert.ok(brief.story.startsWith(`If ${brief.top.label} is out,`), brief.story);
  assert.equal(brief.top.label, 'Priya Raman', 'demo company: the top person today');
  // The page plays exactly that person.
  const main = read('../../static/app/src/main.js');
  assert.match(main, /const top = S\.brief\?\.top;\n  if \(top\) runScenario\(\{ type: 'person', id: top\.id \}, \{ play: true \}\);/);
  assert.match(main, /id="playFail" type="button">▶ \$\{esc\(playLabel\(b\)\)\}<\/button>/);
  assert.equal(playLabel({ top: null }), null);
});

test('the counter ends exactly on the engine output (stalled, delayed, missing a due date), for every person', () => {
  for (const p of graph.people) {
    const r = simulate(graph, { remove: { type: 'person', id: p.id }, config: cfg });
    const plan = playPlan(r, cfg.horizonDays);
    const end = counterAt(r, plan, plan.totalMs);
    assert.deepEqual({ stalled: end.stalled, delayed: end.delayed, missed: end.missed }, { stalled: r.summary.stalled, delayed: r.summary.delayed, missed: r.summary.atRisk }, p.name);
    assert.equal(end.done, true);
  }
  // and for the top person the end state matches the Briefing story numbers
  const r = simulate(graph, { remove: { type: 'person', id: brief.top.id }, config: cfg });
  const end = counterAt(r, playPlan(r, cfg.horizonDays), PLAY.totalMs);
  assert.deepEqual([end.stalled, end.delayed, end.missed], [brief.top.s.stalled, brief.top.s.delayed, brief.top.s.atRisk]);
  assert.deepEqual([end.stalled, end.delayed, end.missed], [14, 25, 15], 'what the page and the agent say for Priya Raman');
});

test('the sequence lasts 6 to 8 seconds, starts at zero, only counts up, and the cascade lands before the end', () => {
  assert.ok(PLAY.totalMs >= 6000 && PLAY.totalMs <= 8000);
  const r = simulate(graph, { remove: { type: 'person', id: brief.top.id }, config: cfg });
  const plan = playPlan(r, cfg.horizonDays);
  assert.deepEqual(counterAt(r, plan, 0), { stalled: 0, delayed: 0, missed: 0, day: 0, done: false });
  let prev = counterAt(r, plan, 0);
  for (let e = 50; e <= plan.totalMs; e += 50) {
    const c = counterAt(r, plan, e);
    for (const k of ['stalled', 'delayed', 'missed', 'day']) assert.ok(c[k] >= prev[k], `${k} went down at ${e} ms`);
    prev = c;
  }
  assert.ok(Math.max(...r.affected.map(a => revealedAt(a, plan))) <= plan.fadeMs + plan.cascadeMs, 'last hop inside the cascade window');
  assert.equal(dayAt(plan, plan.dayToMs), plan.maxDay);
  assert.ok(plan.maxDay >= Math.max(...r.affected.map(a => a.slipsOnDay ?? 0)));
});

test('Escape stops the sequence, Replay replays it, reduced motion jumps to the end, the headline waits for the end', () => {
  const main = read('../../static/app/src/main.js');
  assert.match(main, /else if \(S\.play\) endPlay\(\);/, 'Escape while playing -> end state');
  assert.match(main, /\$\('replay'\)\.onclick = \(\) => \{ if \(S\.playRemove\) runScenario\(S\.playRemove, \{ play: true \}\); \};/);
  assert.match(main, /return endPlay\(\); \/\/ reduced motion: the end state at once/);
  assert.match(main, /const text = S\.play \? null : S\.result \? scenarioHeadline\(S\.result\)/);
  assert.match(main, /renderCounter\(counterAt\(S\.result, S\.playPlan, S\.playPlan\.totalMs\)\);\n  renderHero\(\);/, 'the end shows the final counter, then the headline');
  const html = read('../../static/app/index.html');
  assert.match(html, /<button id="replay" class="ghost" type="button">/);
});

test('agent text: no @ mentions, and answers without an action say "No dataset used."', () => {
  const m = read('../../manifest.yml');
  assert.match(m, /Never put @ before anyone's name\./);
  assert.match(m, /If you answer without calling an action, your answer has no "Dataset:" line: start it with "No dataset used\." and, if the user asks anything about the data, offer to run an action instead of answering from memory\./);
});
