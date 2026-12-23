// What of the pages' accessibility can be checked without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { failedWord } from '../../web/src/agent-view.js';

test('a failed or rejected step says so in words, not only in red', () => {
  assert.equal(failedWord({ kind: 'check', label: 'Checked 9 claims' }), 'some rejected');
  assert.equal(failedWord({ kind: 'check', label: 'Second reader: 6 claims' }), 'some rejected');
  assert.equal(failedWord({ kind: 'check', label: 'Second reader unavailable' }), 'failed');
  assert.equal(failedWord({ kind: 'model', label: 'gemini' }), 'failed');
  assert.equal(failedWord({ kind: 'tool', label: 'read_file a.py' }), 'failed');
});
