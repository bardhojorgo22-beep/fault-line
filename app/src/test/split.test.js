// Part B stage 4 (before/after split) and the review fixes before it: side-panel numbers hidden during Play,
// a loading screen with no empty frame, the demo company built in the browser, a smaller bootstrap, agent text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateDemoCompany, indexGraph, resolveConfig, computeCriticality, personExposure, simulate, briefing } from '../engine/index.js';
import { buildLayout, missed } from '../../static/app/src/mapview.js';
import { readTokens } from '../../static/app/src/tokens.js';
import { splitSummary, dropState, afterTitle, SPLIT } from '../../static/app/src/split.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const main = read('../../static/app/src/main.js');
const html = read('../../static/app/index.html');
const T = readTokens(n => (n === 'font' ? 'sans-serif' : '#123456'));
const graph = generateDemoCompany();
const cfg = resolveConfig();
const idx = indexGraph(graph, cfg);
const exposure = new Map(personExposure(idx, computeCriticality(idx)).map(p => [p.personId, p]));
const L = buildLayout(graph, { exposure, idx, T, aspect: 2 });
const brief = briefing(graph, { config: cfg });

test('split: the connections that drop out are exactly the unavailable person\'s, and the numbers are the scenario\'s', () => {
  const r = simulate(graph, { remove: { type: 'person', id: brief.top.id }, config: cfg });
  const s = splitSummary(r, L.links);
  const id = brief.top.id;
  const touches = l => l.source.id === id || l.target.id === id;
  assert.ok(s.lost.length > 0);
  assert.ok(s.lost.every(touches));
  assert.ok(!s.kept.some(touches));
  assert.equal(s.lost.length + s.kept.length, L.links.length);
  assert.deepEqual([s.today.connections, s.after.connections, s.after.lost], [L.links.length, L.links.length - s.lost.length, s.lost.length]);
  assert.deepEqual([s.after.stalled, s.after.delayed], [r.summary.stalled, r.summary.delayed]);
  assert.deepEqual([s.after.stalled, s.after.delayed], [14, 25], 'Priya Raman, as on the page and the agent');
  assert.equal(s.after.missedByDay1, r.affected.filter(x => missed(x, 1)).length);
  assert.equal(afterTitle(r.meta.scenario.label), 'The day after Priya Raman is gone');
  // a team: every member's connections drop out
  const team = simulate(graph, { remove: { type: 'team', id: graph.teams[0].id }, config: cfg });
  const ts = splitSummary(team, L.links);
  const members = new Set(team.meta.scenario.removedPeople.map(p => p.id));
  assert.ok(ts.lost.every(l => members.has(l.source.id) || members.has(l.target.id)));
  assert.ok(ts.lost.length > s.lost.length);
});

test('split: lost connections hold, then fade and drop out; reduced motion removes them at once', () => {
  assert.deepEqual(dropState(0, false), { a: 1, dy: 0 });
  const mid = dropState(SPLIT.holdMs + SPLIT.dropMs / 2, false);
  assert.ok(mid.a > 0 && mid.a < 1 && mid.dy > 0);
  assert.equal(dropState(SPLIT.holdMs + SPLIT.dropMs, false).a, 0);
  assert.deepEqual(dropState(0, true), { a: 0, dy: 0 });
});

test('split is optional: opened from the scenario panel only; the first screen and the Play button are unchanged', () => {
  const brf = main.slice(main.indexOf('function renderBriefing()'), main.indexOf('function renderBriefing()') + 3000);
  assert.ok(!/splitBtn|Before \/ after/.test(brf), 'not on the Briefing');
  assert.ok(!/splitBtn/.test(html), 'not in the static page');
  const scen = main.slice(main.indexOf('function renderScenario()'));
  assert.match(scen, /<button id="splitBtn" type="button">⇆ Before \/ after<\/button>/);
  assert.match(main, /id="playFail" type="button">▶ /, 'Play still leads the Briefing');
  assert.match(main, /card\.querySelector\('#close'\)\.focus\(\);/, 'keyboard: focus moves into the dialog (Escape closes it)');
});

test('during Play the side-panel numbers stay hidden until the sequence ends', () => {
  assert.match(main, /<div id="scenNums"\$\{S\.play \? ' hidden' : ''\}>/);
  assert.match(main, /The numbers appear when the sequence ends\./);
  const end = main.slice(main.indexOf('function endPlay()'), main.indexOf('function endPlay()') + 300);
  assert.match(end, /\$\('scenNums'\)\.hidden = false/);
  // the hidden block holds the tiles, the impact score and the resilience arrow
  const block = main.slice(main.indexOf('<div id="scenNums"'), main.indexOf('id="splitBtn"'));
  for (const s of ['tile stalled', 'tile delayed', 'tile risk', 'scenario impact', 'class="arrow"']) assert.ok(block.includes(s), s);
});

test('first load: the HTML shows the logo and "Loading Fault Line…" before any script runs; hidden once drawn or empty', () => {
  const boot = html.indexOf('<div id="boot" role="status">');
  assert.ok(boot > 0 && html.slice(boot, boot + 600).includes('Loading Fault Line…'));
  assert.ok(html.slice(boot, boot + 600).includes('class="logo"'));
  assert.match(main, /function loaded\(\) \{\n  \$\('boot'\)\.hidden = true;/);
  assert.match(main, /function showEmpty\(error\) \{\n  loaded\(\);/);
  assert.match(main, /renderBriefing\(\);\n  loaded\(\);\n\}/);
});

test('first load: demo company built in the browser (same deterministic generator as the server), no write on page load', () => {
  assert.equal(JSON.stringify(generateDemoCompany()), JSON.stringify(generateDemoCompany()));
  assert.match(main, /dataset === 'demo' \? \{ ok: true, dataset: 'demo', graph: generateDemoCompany\(\), notes: \[\] \}/);
  assert.match(read('../service.js'), /if \(dataset === DATASETS\.demo\) return \{ dataset, graph: generateDemoCompany\(\), notes: \[\] \};/);
  assert.match(main, /await load\(S\.dataset, \{ persist: false \}\);/);
  assert.match(main, /if \(persist\) invoke\('setDataset'/);
  assert.match(read('../index.js'), /rv\.define\('bootstrap', async \(\{ context \}\) => \{[\s\S]{0,400}return \{ settings: await getSettings\(\) \};/);
});

test('agent text: exactly five chat actions; handover tasks only on the page; publishing is the one chat write', () => {
  const m = read('../../manifest.yml');
  assert.match(m, /Your chat actions are exactly these five: find-fragile-spots, simulate-outage, explain-impact, who-can-cover and publish-findings\. Never offer to do anything else in chat\. Handover tasks are created only on the Fault Line page \(Heal, then Suggest handovers\), never in chat\. Publishing findings is the one write available from this chat, and only after the user confirms\./);
  for (const k of ['find-fragile-spots', 'simulate-outage', 'explain-impact', 'who-can-cover', 'publish-findings']) assert.match(m, new RegExp(`- key: ${k}\\n`));
});
