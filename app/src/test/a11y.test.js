// Keyboard access to the side-panel lists (people, work items). Found in the 2026-12-13 design audit:
// the rows were <li> with only a click handler, so Tab never reached them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isActivateKey } from '../../static/app/src/a11y.js';

const main = readFileSync(new URL('../../static/app/src/main.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../static/app/src/style.css', import.meta.url), 'utf8');

test('Enter and Space activate; other keys do not', () => {
  assert.equal(isActivateKey({ key: 'Enter' }), true);
  assert.equal(isActivateKey({ key: ' ' }), true);
  assert.equal(isActivateKey({ key: 'Tab' }), false);
  assert.equal(isActivateKey({ key: 'a' }), false);
});

test('every clickable list row is focusable and announced as a button', () => {
  const rows = main.match(/<li data-(person|item|b)=[^>]*>/g) || [];
  assert.ok(rows.length >= 3, `expected the Briefing, person and item rows, found ${rows.length}`);
  for (const r of rows) assert.match(r, /tabindex="0" role="button"/, r);
});

test('list rows get click AND keyboard handlers (no click-only rows)', () => {
  assert.doesNotMatch(main, /li\.onclick\s*=/);
  assert.equal((main.match(/\[data-(person|item|b)\]'\)\.forEach\(li => onActivate\(/g) || []).length, 3);
});

test('focus is visible on rows and controls', () => {
  assert.match(css, /\.list li\[tabindex\]:focus-visible/);
  assert.match(css, /button:focus-visible/);
  assert.doesNotMatch(css, /outline:\s*(none|0)\b/);
});
