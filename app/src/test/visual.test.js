// Part B stage 1 (foundation): design tokens, the logo mark, contrast and "no outside requests" for the UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOKEN_NAMES, readTokens, alpha } from '../../static/app/src/tokens.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../../static/app/src/style.css');
const html = read('../../static/app/index.html');
const UI_JS = ['main.js', 'heal.js', 'seed.js', 'about.js', 'a11y.js', 'tokens.js'];
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
const root = rootMatch[1];
const outsideRoot = css.replace(rootMatch[0], '').replace(/\/\*[\s\S]*?\*\//g, '');
const defined = new Map([...root.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const resolve = name => { let v = defined.get(name); for (let i = 0; i < 5 && v?.startsWith('var(--'); i++) v = defined.get(v.slice(6, -1)); return v; };

test('every colour lives in the :root tokens: no colour literal anywhere else in the UI', () => {
  assert.ok(defined.size >= 60, `expected the full token set, found ${defined.size}`);
  const lines = outsideRoot.split('\n').filter(l => COLOUR.test(l));
  assert.deepEqual(lines, [], 'colour literal outside :root in style.css');
  for (const f of UI_JS) {
    let src = read(`../../static/app/src/${f}`).replace(/\/\/.*$/gm, '');
    if (f === 'tokens.js') { // alpha() builds "rgba(" from a token: the one allowed line
      const builder = '  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;';
      assert.ok(src.includes(builder)); src = src.replace(builder, '');
    }
    assert.doesNotMatch(src, COLOUR, `colour literal in ${f}`);
  }
  assert.doesNotMatch(html, COLOUR, 'colour literal in index.html');
});

test('every var(--x) the stylesheet uses is defined, and so is every token the canvas reads', () => {
  const used = new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map(m => m[1]));
  for (const u of used) assert.ok(defined.has(u), `--${u} is used but not defined`);
  for (const name of Object.values(TOKEN_NAMES)) assert.ok(defined.has(name), `canvas token --${name} is not defined`);
  const t = readTokens(resolve);
  for (const [k, v] of Object.entries(t)) if (typeof v === 'string') assert.ok(v.length, `token ${k} is empty`);
  assert.equal(t.teams.length, 8);
  assert.deepEqual(Object.keys(t.state), ['stalled', 'delayed', 'weakened', 'orphaned-doc']);
});

test('alpha() turns a token colour into a faded canvas colour', () => {
  assert.equal(alpha('#ff5d5d', 0.5), 'rgba(255,93,93,0.5)');
  assert.equal(alpha('#fff', 1), 'rgba(255,255,255,1)');
  assert.equal(alpha('#6e87a5', 2), 'rgba(110,135,165,1)', 'clamped');
  assert.equal(alpha('not-a-colour', 0.5), 'not-a-colour');
});

test('the logo is an inline SVG mark, hidden from screen readers, with no outside requests anywhere in the UI', () => {
  assert.match(html, /<svg class="logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">/);
  assert.doesNotMatch(html, /<link\b|<img\b|src="http|href="http/);
  assert.doesNotMatch(css, /@import|url\(|@font-face/);
  for (const f of UI_JS) assert.doesNotMatch(read(`../../static/app/src/${f}`), /https?:\/\//, f);
  assert.doesNotMatch(html, /style="/, 'no inline style attributes (CSP)');
});

// WCAG 2.x relative luminance and contrast ratio.
const lum = hex => { let h = hex.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('text colour pairs meet WCAG AA (4.5:1)', () => {
  const pairs = [
    ['text', 'bg'], ['text', 'panel'], ['text', 'raised'], ['text', 'sunken'], ['muted', 'bg'], ['muted', 'panel'], ['muted', 'surface-top'], ['muted', 'sunken'],
    ['white', 'selected'], ['white', 'hover'], ['accent-ink', 'accent'], ['accent', 'panel'],
    ['notice-text', 'notice-bg'], ['notice-site-text', 'notice-site-bg'], ['note', 'panel'],
    ['pill-stall-ink', 'pill-stall-bg'], ['pill-delay-ink', 'pill-delay-bg'], ['pill-weak-ink', 'pill-weak-bg'],
    ['pill-doc-ink', 'pill-doc-bg'], ['pill-risk-ink', 'pill-risk-bg'], ['text', 'pill-bg'],
    ['stall', 'sunken'], ['delay', 'sunken'], ['missed', 'sunken'], ['map-label', 'bg'], ['map-removed-label', 'bg'],
  ];
  const low = [];
  for (const [fg, bg] of pairs) {
    const r = ratio(resolve(fg), resolve(bg));
    if (r < 4.5) low.push(`${fg} on ${bg}: ${r.toFixed(2)}`);
  }
  assert.deepEqual(low, []);
});
