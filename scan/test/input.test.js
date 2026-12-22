// What the public endpoint accepts, and what must never leave it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRepo } from '../gitclient.js';
import { looksLikeEmail } from '../classify.js';
import { makeIdentifier } from '../identity.js';

test('only github.com owner/repo is accepted', () => {
  for (const input of ['pallets/flask', 'https://github.com/pallets/flask', 'github.com/pallets/flask.git', 'https://github.com/pallets/flask/tree/main/src']) {
    assert.deepEqual(parseRepo(input), { owner: 'pallets', repo: 'flask' }, input);
  }
  for (const input of ['', 'flask', 'https://gitlab.com/a/b', 'https://github.com.evil.test/a/b', 'a/..', 'a b/c', 'file:///etc/passwd', '-x/y', 'a;rm -rf/b', '$(id)/x']) {
    assert.equal(parseRepo(input), null, input);
  }
});

test('address-like text is recognised, ordinary paths are not', () => {
  assert.ok(looksLikeEmail('someone@example.com'));
  assert.ok(looksLikeEmail('keys/someone@example.org.pub'));
  for (const ok of ['packages/@vue/core/index.ts', 'node_modules/@types/node', 'img/logo@2x.png', 'src/a.ts']) assert.ok(!looksLikeEmail(ok), ok);
});

test('a git name that is an address is never returned as a name', () => {
  const who = makeIdentifier();
  const a = who.identify('pat@example.com', 'pat@example.com');
  assert.equal(who.nameOf(a), null);
  who.identify('Pat Example', 'pat@example.com');
  assert.equal(who.nameOf(a), 'Pat Example');
});

test('one address is one person whatever the name, one full name is one person whatever the address', () => {
  const who = makeIdentifier();
  const commits = [['Sam', 'sam@one.test'], ['Sam Sample', 'sam@one.test'], ['Sam Sample', 'sam@two.test'], ['ssample', 'sam@two.test']];
  for (const [n, e] of commits) who.identify.register(n, e);
  assert.deepEqual([...new Set(commits.map(([n, e]) => who.identify(n, e)))], [0]);
});

test('placeholder addresses and single first names do not merge strangers', () => {
  const who = makeIdentifier();
  assert.notEqual(who.identify('Kim Arbor', 'root@build.test'), who.identify('Lee Birch', 'root@build.test'));
  assert.notEqual(who.identify('Alex', 'alex@one.test'), who.identify('Alex', 'alex@two.test'));
});
