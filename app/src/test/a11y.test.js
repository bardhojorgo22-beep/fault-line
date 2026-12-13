// Keyboard access to the side-panel lists (people, work items). Found in the 2026-12-13 design audit:
// the rows were <li> with only a click handler, so Tab never reached them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isActivateKey, popoverNext } from '../../static/app/src/a11y.js';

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

test('the "?" detail opens on click and on keyboard focus, and closes on Escape', () => {
  assert.equal(popoverNext(false, { type: 'focus' }), true, 'Tab onto it opens it');
  assert.equal(popoverNext(true, { type: 'keydown', key: 'Escape' }), false, 'Escape closes it');
  assert.equal(popoverNext(false, { type: 'click' }), true, 'a click opens it');
  assert.equal(popoverNext(true, { type: 'click' }), false, 'a second click closes it');
  // Mouse: pointerdown, then focus (does not open), then click (opens). Seen live: without this the click closed it again.
  assert.equal(popoverNext(false, { type: 'focus', pointer: true }), false);
  assert.equal(popoverNext(popoverNext(false, { type: 'focus', pointer: true }), { type: 'click' }), true, 'one mouse click opens it');
  assert.equal(popoverNext(true, { type: 'blur' }), false);
  assert.equal(popoverNext(true, { type: 'keydown', key: 'a' }), true);
  // Wired in the page: the button controls a visible element (not a hover-only title tooltip).
  assert.match(main, /aria-controls="whyPop" aria-expanded="false"/);
  assert.match(main, /<p class="whypop" id="whyPop" role="note" hidden>/);
  assert.match(main, /wirePopover\(\$\('whyQ'\), \$\('whyPop'\)\)/);
  assert.doesNotMatch(main, /class="q"[^>]*title=/);
});
