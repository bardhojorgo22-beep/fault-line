// What of the pages' accessibility can be checked without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { failedWord } from '../../web/src/agent-view.js';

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

test('a failed or rejected step says so in words, not only in red', () => {
  assert.equal(failedWord({ kind: 'check', label: 'Checked 9 claims' }), 'some rejected');
  assert.equal(failedWord({ kind: 'check', label: 'Second reader: 6 claims' }), 'some rejected');
  assert.equal(failedWord({ kind: 'check', label: 'Second reader unavailable' }), 'failed');
  assert.equal(failedWord({ kind: 'model', label: 'gemini' }), 'failed');
  assert.equal(failedWord({ kind: 'tool', label: 'read_file a.py' }), 'failed');
});
