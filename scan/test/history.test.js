// The pack parser and history walk, checked against what real git says about the same repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parsePack } from '../pack.js';
import { isBot } from '../classify.js';
import { walkHistory, parseCommit, parseTree, makeTreeReader, diffTrees } from '../history.js';
import { analyzeHistory } from '../analyze.js';
import { classifyPath } from '../classify.js';
import { makeIdentifier } from '../identity.js';
import { gitChanges } from '../verify.js';
import { buildFixture, hasGit, PEOPLE } from './fixture.js';

const skip = hasGit() ? false : 'git is not installed';

test('pack parser returns exactly the commits and trees git packed, with git\'s own ids', { skip }, () => {
  const { dir, head, pack } = buildFixture();
  const { objects, count } = parsePack(pack);
  const expected = execFileSync('git', ['rev-list', '--objects', '--filter=blob:none', head], { cwd: dir }).toString().trim().split('\n').map(l => l.slice(0, 40));
  assert.equal(count, expected.length);
  assert.deepEqual([...objects.keys()].sort(), expected.sort());
});

test('pack parser resolves deltas (the fixture pack has some)', { skip }, () => {
  const { pack } = buildFixture();
  const { deltas } = parsePack(pack);
  assert.ok(deltas > 0, 'no delta objects in the fixture pack: this would prove nothing');
});

test('every commit\'s changes match git log --no-renames', { skip }, () => {
  const { dir, head, pack } = buildFixture();
  const { objects } = parsePack(pack);
  const readTree = makeTreeReader(objects);
  const commits = new Map([...objects].filter(([, o]) => o.type === 'commit').map(([sha, o]) => [sha, parseCommit(o.data)]));
  const expected = gitChanges(dir, head);
  assert.equal(commits.size, expected.size);
  for (const [sha, c] of commits) {
    if (c.parents.length > 1) { assert.deepEqual(expected.get(sha).changes, []); continue; }
    const tree = c.parents.length ? commits.get(c.parents[0]).tree : null;
    const ours = diffTrees(readTree, tree, c.tree).map(x => `${x.status} ${x.path}`).sort();
    assert.deepEqual(ours, expected.get(sha).changes, `commit ${sha.slice(0, 7)}`);
    assert.equal(c.email, expected.get(sha).email);
    assert.equal(c.ts, expected.get(sha).ts);
  }
});

test('walk: rename is delete+add, re-added files start again, bots do not count, merges add nothing', { skip }, () => {
  const { head, pack } = buildFixture();
  const { objects } = parsePack(pack);
  const who = makeIdentifier();
  const w = walkHistory({ objects, head, identify: who.identify, keepPath: p => classifyPath(p) !== null });
  const nameOf = i => who.nameOf(i);
  const file = p => { const f = w.files.get(p); return { creator: f.creator < 0 ? null : nameOf(f.creator), changes: Object.fromEntries([...f.changes].map(([i, n]) => [nameOf(i), n])) }; };
  assert.deepEqual(file('src/a.js'), { creator: 'Ada Synthetic', changes: { 'Ada Synthetic': 2, 'Bo Synthetic': 1 } }); // two addresses, one person
  assert.equal(file('src/c.js').creator, 'Ada Synthetic'); // moved by Ada: a new file, created by the mover
  assert.equal(w.files.get('src/b.js').gone, true);
  assert.deepEqual(file('docs/x.md'), { creator: 'Cy Synthetic', changes: { 'Cy Synthetic': 1 } });
  assert.deepEqual(file('src/d.js'), { creator: 'Cy Synthetic', changes: { 'Cy Synthetic': 1 } });
  assert.deepEqual(file('package.json'), { creator: null, changes: {} });
  assert.equal(w.stats.merges, 1);
  assert.equal(w.stats.bots, 1);
});

test('the result has no email addresses, and names only when asked for', { skip }, () => {
  const { head, pack } = buildFixture();
  const { objects } = parsePack(pack);
  const repo = { owner: 'example', repo: 'fixture' };
  const anon = analyzeHistory({ objects, head, repo });
  const text = JSON.stringify(anon);
  assert.doesNotMatch(text, /@example\.|users\.noreply|Synthetic|dependabot/);
  assert.equal(anon.people.length, 3);
  assert.equal(anon.people[0].label, 'Contributor 1');
  const named = analyzeHistory({ objects, head, repo, names: true });
  assert.deepEqual(named.people.map(p => p.name).sort(), [PEOPLE.ada[0], PEOPLE.bo[0], PEOPLE.cy[0]]);
  assert.doesNotMatch(JSON.stringify(named), /@example\./);
});

test('old tree modes are read the way git reads them (zero-padded folders, group-writable files)', () => {
  const entry = (mode, name, n) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.alloc(20, n)]);
  const tree = parseTree(Buffer.concat([entry('040000', 'docs', 1), entry('100664', 'a.py', 2), entry('100775', 'b.sh', 3), entry('160000', 'sub', 4)]));
  assert.deepEqual(tree.map(e => [e.name, e.mode, e.dir, e.file]), [['docs', '40000', true, false], ['a.py', '100644', false, true], ['b.sh', '100755', false, true], ['sub', '160000', false, false]]);
});

test('a commit dated 1970 does not become the start of the history', () => {
  const tree = 'a'.repeat(40);
  const commit = (ts, parent) => ({ type: 'commit', data: Buffer.from(`tree ${tree}\n${parent ? `parent ${parent}\n` : ''}author Some One <s@one.test> ${ts} +0000\ncommitter Some One <s@one.test> ${ts} +0000\n\nx\n`) });
  const objects = new Map([[tree, { type: 'tree', data: Buffer.alloc(0) }], ['b'.repeat(40), commit(0)], ['c'.repeat(40), commit(1600000000, 'b'.repeat(40))]]);
  const w = walkHistory({ objects, head: 'c'.repeat(40), identify: () => 0, keepPath: () => true });
  assert.equal(w.first, 1600000000);
});

test('a commit dated far in the future does not become "today"', () => {
  const sha = c => c.repeat(40);
  const tree = c => ({ type: 'tree', data: Buffer.concat([Buffer.from('100644 a.py\0'), Buffer.alloc(20, c)]) });
  const commit = (name, day, root, parent) => ({ type: 'commit', data: Buffer.from(`tree ${root}\n${parent ? `parent ${parent}\n` : ''}author ${name} <${name}@one.test> ${Date.parse(day) / 1000} +0000\ncommitter x <x@one.test> 0 +0000\n\nx\n`) });
  const objects = new Map([
    [sha('1'), tree(1)], [sha('2'), tree(2)], [sha('3'), tree(3)],
    [sha('a'), commit('ann', '2023-01-01', sha('1'))], [sha('b'), commit('ben', '2023-06-01', sha('2'), sha('a'))], [sha('c'), commit('cas', '2090-01-01', sha('3'), sha('b'))],
  ]);
  const r = analyzeHistory({ objects, head: sha('c'), repo: { owner: 'example', repo: 'clock' } });
  assert.deepEqual([r.window.asOf, r.window.until], ['2023-06-01', '2023-06-01']);
  assert.deepEqual(r.people.map(p => p.inactive), [false, false, false]);
  assert.equal(r.years.at(-1).year, 2023);
});

test('a commit an AI tool signs as itself is not a person\'s, and a person called Claude still is', () => {
  assert.ok(isBot('Claude', 'noreply@anthropic.com'));
  assert.ok(isBot('Cursor Agent', 'cursoragent@cursor.com'));
  assert.ok(!isBot('Claude', 'claude@example.com'));
  assert.ok(!isBot('Claude Shannon', 'shannon@example.com'));
  assert.ok(!isBot('Ada', 'ada@anthropic.com'));
});

test('release notes are left out, and a program that happens to be called history or news is not', () => {
  for (const kept of ['scan/history.js', 'src/history.ts', 'app/news.py', 'lib/changes.go', 'db/changelog.sql']) assert.equal(classifyPath(kept)?.kind, 'code', kept);
  for (const left of ['CHANGELOG.md', 'History.md', 'CHANGES.rst', 'docs/changes.md', 'NEWS', 'release-notes.txt', 'CHANGES.json', 'changelog.html']) assert.equal(classifyPath(left), null, left);
});

test('under bin/, source files count and everything else does not', () => {
  for (const kept of ['src/bin/tool/app.rs', 'bin/cli.js', 'packages/cli/bin/run.ts']) assert.equal(classifyPath(kept)?.kind, 'code', kept);
  for (const left of ['bin/rails', 'app/bin/Debug/app.json', 'bin/tool.exe', 'bin/README.md', 'bin/npm']) assert.equal(classifyPath(left), null, left);
});
