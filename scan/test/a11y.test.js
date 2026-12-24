// What of the pages' accessibility can be checked without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowsFromSteps } from '../../web/src/trace-rows.js';

const web = file => readFileSync(new URL(`../../web/${file}`, import.meta.url), 'utf8');

test('each page has one main landmark, a skip link to its stage and a line for screen readers', () => {
  for (const page of ['index.html', 'agent.html']) {
    const html = web(page);
    assert.equal(html.match(/<main[\s>]/g).length, 1, page);
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    for (const inside of ['<h1>', 'id="stage"', '<p id="say" class="sr" role="status"></p>']) assert.ok(main.includes(inside), `${page}: ${inside}`);
    assert.match(html, /<body>\s*<a class="skip" href="#stage">/, page);
  }
});

test('every kind of bar in the trace stands out from its track (3:1)', () => {
  const css = web('src/style.css') + web('src/agent.css');
  const vars = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(m => [m[1], m[2]]));
  const light = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const track = css.match(/\.ag-track \{[^}]*background: (#[0-9a-f]{6})/)[1];
  const kinds = [...css.matchAll(/((?:\.k-[a-z]+(?:, )?)+) \{ background: ([^;]+);/g)];
  assert.ok(kinds.length >= 6, 'the bar colours were not found');
  for (const [, name, value] of kinds) {
    const colour = value.match(/var\((--[\w-]+)\)/) ? vars[value.match(/var\((--[\w-]+)\)/)[1]] : value.match(/#[0-9a-f]{6}/i)[0]; // stripes: the darker one comes first
    const [hi, lo] = [light(colour), light(track)].sort((a, b) => b - a);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 3, `${name} ${colour} on ${track}: ${((hi + 0.05) / (lo + 0.05)).toFixed(2)}`);
  }
});

test('a failed, refused or struck step says so in words, not only in red', () => {
  const step = (n, kind, label, detail, status = 'ok') => ({ n, at: n * 100, ms: 50, kind, label, detail, status });
  const rows = rowsFromSteps([
    step(1, 'model', 'gemini', 'gemini: it was overloaded and refused', 'error'),
    step(2, 'tool', 'read_file a.py', 'There is no file of that name.', 'error'),
    step(3, 'check', 'Checked 9 claims', '8 hold up, 1 do not', 'error'),
    step(4, 'check', 'Second reader: 6 claims', '3 shown by their quotes, 2 partly, 1 not', 'error'),
    step(5, 'check', 'Second reader unavailable', 'no answer in time', 'error'),
  ]);
  assert.deepEqual(rows.map(r => [r.bad, r.title]), [
    ['failed', 'Model call failed: overloaded'],
    ['failed', 'read_file'],
    ['refused', 'Git check: 8 hold, 1 refused'],
    ['struck', 'Second reader: 3 shown, 2 partly, 1 struck'],
    ['failed', 'Second reader unavailable'],
  ]);
  // A tool's title is its name, so the row adds the word itself.
  assert.match(web('src/trace-view.js'), /r\.bad && !\/\(refused\|struck\|failed\|unavailable\)\/\.test\(r\.title\)/);
});

test('a step not yet reached in a replay is grey and still readable (4.5:1)', () => {
  const css = web('src/style.css') + web('src/agent.css');
  const light = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const grey = css.match(/\.ag-row\.ag-later :is\([^)]*\) \{ color: (#[0-9a-f]{6})/)[1];
  assert.ok(1.05 / (light(grey) + 0.05) >= 4.5, `${grey} on white`);
});
