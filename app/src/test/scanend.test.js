// Jarvis 2026-12-13: when a scan finished while the demo company was open, the page switched itself to
// "This site" and put real names on screen. It must never switch away from the demo company on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterScanView } from '../engine/scanprogress.js';

const main = readFileSync(new URL('../../static/app/src/main.js', import.meta.url), 'utf8');
const scanFn = main.slice(main.indexOf('export async function scan('), main.indexOf('function wireUi()'));

test('a finished scan reloads "This site" only when it is open', () => {
  assert.equal(afterScanView('site'), 'load-site');
  assert.equal(afterScanView('demo'), 'stay');
  assert.equal(afterScanView(undefined), 'stay');
});

test('scan(): every load of "This site" is guarded by afterScanView', () => {
  assert.ok(scanFn.length > 200, 'scan() found in main.js');
  const loads = scanFn.match(/load\('site'\)/g) || [];
  assert.equal(loads.length, 1);
  assert.match(scanFn, /if \(afterScanView\(S\.dataset\) === 'load-site'\) \{ say\('Scan finished\.'\); await load\('site'\); \}/);
});

test('while the demo company is open, scan progress keeps the SYNTHETIC label in the notice', () => {
  assert.match(scanFn, /if \(S\.dataset === 'demo'\) \{ S\.bgNote = /);
  assert.match(main, /S\.bgNote\s*\n?\s*\? `<b>SYNTHETIC<\/b> demo data/);
});

test('"Scan and show this site" (after demo data) switches to This site once the scan finishes, without a second load', () => {
  const seed = readFileSync(new URL('../../static/app/src/seed.js', import.meta.url), 'utf8');
  assert.match(seed, /Scan and show this site/);
  assert.match(seed, /if \(\(await scan\(\)\) && S\.dataset !== 'site'\) await load\('site'\);/);
});

test('one list and one resilience: the side panel has no second ranked list, the Briefing shows no resilience', () => {
  assert.ok(!main.includes('Hidden single points of failure'));
  const rb = main.slice(main.indexOf('function renderBriefing'), main.indexOf('function analyse'));
  assert.ok(!/S\.res\b|Resilience \$\{/.test(rb), 'renderBriefing shows no resilience');
});

test('the Briefing never takes more than half the stage, so the map keeps at least half', () => {
  const css = readFileSync(new URL('../../static/app/src/style.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/#briefing\s*\{[^}]*\}/g)].map(m => m[0]);
  assert.ok(rules.length >= 2);
  for (const r of rules) { const m = r.match(/max-height:\s*(\d+)%/); if (m) assert.ok(+m[1] <= 50, r); }
  assert.match(css, /#mapArea \{[^}]*flex: 1/);
});
