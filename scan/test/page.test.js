// What the main page states, checked against hand-made scans: the plan's order, its first folders, what is said about
// "after the handover", and the sentences about what was left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoverPlan, tierOf } from '../handover.js';
import { repoDataset } from '../../web/src/data/repo.js';
import { demoDataset } from '../../web/src/data/demo.js';

const person = (n, inactive = false) => ({ id: `c${n}`, label: `Contributor ${n}`, inactive, last: inactive ? '2020-01-01' : '2026-01-01', authored: 0 });
const file = (p, k = 'code', t = 5) => ({ p, k, t, r: 2, d: 10, c: 0 });

test('paths sort into source, tests, tooling and the rest', () => {
  const tier = (p, k = 'code') => tierOf({ p, k });
  for (const p of ['src/app.py', 'setup.py', 'lib/tools/search.js', 'src/main/java/com/example/App.java']) assert.equal(tier(p), 0, p);
  assert.equal(tier('tests/test_app.py', 'test'), 1);
  for (const p of ['scripts/release.ts', 'compiler/scripts/build.mjs', 'script/test.sh', '.github/scripts/x.js', 'app/migrations/0001.py', 'vite.config.ts', '.eslintrc.js']) assert.equal(tier(p), 2, p);
  assert.equal(tier('pyproject.toml', 'config'), 2);
  for (const p of ['examples/a/index.js', 'playground/x/main.ts', 'docs_src/a.py', 'demos/chat/chat.py']) assert.equal(tier(p), 3, p);
  assert.equal(tier('docs/releases/1.8.txt', 'docs'), 3);
  assert.equal(tier('examples/tutorial/tests/test_db.py', 'test'), 3);
});

// Contributor 1 alone holds all of it. Release notes are the busiest, the source files the quietest.
const scan = (more = {}) => ({
  repo: { owner: 'example', name: 'repo', head: 'abc1234' }, years: [], depsInfo: null,
  window: { asOf: '2026-01-02', since: '2020-01-01', until: '2026-01-02', commits: 10, merges: 0, bots: 0 },
  stats: { filesIgnored: 3, filesGenerated: 1, filesDropped: 0 },
  people: [person(1), person(2)],
  files: [
    file('docs/releases/1.txt', 'docs', 90), file('docs/releases/2.txt', 'docs', 90), file('docs/releases/3.txt', 'docs', 90),
    file('examples/demo.py'), file('.github/ci.yml', 'config'), file('tests/test_a.py', 'test'),
    file('src/quiet/a.py'), file('src/core/b.py'), file('src/core/c.py'), file('src/core/d.py'),
  ],
  authors: Array.from({ length: 10 }, (_, i) => [i, 0, 5, 4]),
  others: [[6, 1, 2]], // Contributor 2 has changed src/quiet/a.py, so it would only slow down
  co: [], deps: [],
  ...more,
});

test('the plan starts with source code, the folders where most would stall first', () => {
  const effects = new Map(scan().files.map((_, i) => [i, i === 6 ? 'delayed' : 'stalled']));
  const plan = handoverPlan(scan(), { personId: 'c1', effects });
  assert.deepEqual(plan.folders.map(f => f.folder), ['src/core', 'src/quiet', 'tests', '.github', 'docs/releases', 'examples']);
  assert.ok(plan.folders[0].flagged.why.includes('Without them, 3 of these stall'));
  assert.ok(plan.folders[1].flagged.why.includes('Without them, none of these would stall; 1 slows down'));
  // Outside source code, a folder where nothing would stall waits, even if its tier is higher.
  const calm = handoverPlan(scan(), { personId: 'c1', effects: new Map([...effects, [5, 'delayed']]) });
  assert.deepEqual(calm.folders.map(f => f.folder), ['src/core', 'src/quiet', '.github', 'docs/releases', 'examples', 'tests']);
  // Without a simulation the tiers still hold.
  assert.equal(handoverPlan(scan(), { personId: 'c1' }).folders.at(-1).folder.startsWith('src/'), false);
});

test('a checklist line that starts with "the new owner" starts with a capital', () => {
  const [folder] = handoverPlan(scan({ others: [] }), { personId: 'c1' }).folders;
  assert.equal(folder.successor, null);
  assert.ok(folder.checklist.some(c => c.startsWith('The new owner makes one real change')), folder.checklist.join('|'));
});

test('a share of the changes in a folder includes those made to files they are not an author of', () => {
  // src/a.py: theirs, 10 changes. src/b.py: somebody else's, 20 changes, 5 of them theirs. 15 of 30 is half.
  const two = (more = {}, last = {}) => scan({
    files: [file('src/a.py', 'code', 10), { ...file('src/b.py', 'code', 20), ...last }],
    authors: [[0, 0, 5, 10], [1, 1, 9, 15]], others: [[1, 0, 5]], ...more,
  });
  const share = s => handoverPlan(s, { personId: 'c1' }).folders[0].flagged.why.find(w => w.includes('% of the counted changes'));
  assert.equal(share(two()), 'Made 50% of the counted changes in this folder');
  // Of those who have left, a file lists only three, so for one who has left the share can only be a floor.
  const gone = two({ people: [person(1, true), person(2)], others: [] }, { u: 1 });
  assert.equal(share(gone), 'Made at least 33% of the counted changes in this folder');
});

test('a git name cannot become a link, an image or HTML in the downloaded plan', () => {
  const named = (n, name) => ({ ...person(n), name });
  const ds = repoDataset(scan({
    people: [named(1, '[Sign in](https://evil.example/a)'), named(2, '<img src=https://evil.example/p.png>'), named(3, '![x](https://evil.example/q.png)')],
    others: [[7, 1, 9], [8, 2, 4]], // two candidates in one folder: the suggested successor and "also possible"
  }), { showNames: true });
  const md = ds.markdown(ds.plan(ds.defaultKey()));
  assert.match(md, /\*\*Also possible:\*\*/);
  assert.doesNotMatch(md, /(^|[^\\])\[(Sign in|x)\]/);
  assert.doesNotMatch(md, /(^|[^\\])<img/);
});

test('the downloaded plan opens with what is at stake and where to start, and the notes say what was not read', () => {
  const ds = repoDataset(scan({ stats: { filesIgnored: 3, filesGenerated: 1, filesDropped: 0, filesNoHistory: 2 }, depsInfo: { edges: 0, read: 4 }, fetch: { sourcesTruncated: true } }));
  const md = ds.markdown(ds.plan(ds.defaultKey()));
  const head = md.slice(0, md.indexOf('\n## '));
  assert.match(head, /If Contributor 1 leaves, \d+ files stall/);
  assert.match(head, /Read at commit abc1234\. Start with src\/core\/, /);
  assert.match(head, /Contributors are numbered/);
  assert.ok(ds.notes.some(n => n.startsWith('2 other files had no counted change')), ds.notes.join('|'));
  assert.ok(ds.notes.some(n => n.includes('some import links are missing')), ds.notes.join('|'));
});

test('the first three folders are named, and their effect is what the engine gives', () => {
  const ds = repoDataset(scan());
  const key = ds.defaultKey();
  const impact = ds.impact(key, ds.plan(key));
  assert.deepEqual(impact.first.names, ['src/core', 'src/quiet', 'tests']);
  assert.equal(impact.stalled[0], 9);
  assert.equal(impact.first.stalled, 9 - 4); // the three files of src/core and the test
  assert.equal(impact.sourceStalled, 3);
});

test('after the handover: the headline gives the result and the price, and the map marks what was handed over', () => {
  const ds = repoDataset(scan());
  const key = ds.defaultKey();
  const plan = ds.plan(key);
  const story = ds.afterStory(key, plan);
  assert.equal(story.lead, 'After the handover, no file stalls or slows down.');
  // src/quiet's only candidate made two changes, so like the others it "needs an owner".
  assert.match(story.rest, /each of 10 files in 6 folders\. All 6 folders have nobody ready to take over\./);
  const steps = ds.hopsAfterPlan(key, plan);
  assert.equal([...steps.values()].filter(s => s.state === 'handed').length, 10);
  assert.match(ds.stats(key, plan)[3].help, /once the plan is done/);
  assert.doesNotMatch(ds.stats(key)[3].help, /once the plan is done/);
  assert.ok(ds.stats(key, plan)[3].after >= ds.stats(key)[3].after);
  assert.equal(ds.allPeople[0].holds, 10);
  assert.equal(ds.allPeople[1].holds, 0);
});

test('files left out are counted once, and a repository read only in part says so', () => {
  const whole = repoDataset(scan());
  assert.match(whole.notes[1], /^10 files analysed\. 3 files left out: images and other binaries, lock files, changelogs/);
  assert.equal(whole.notes.length, 3);
  const part = repoDataset(scan({ stats: { filesIgnored: 0, filesGenerated: 0, filesDropped: 849 } }));
  assert.match(part.notes[1], /No files left out\./);
  assert.match(part.notes[2], /The other 849 files, the least changed, were not analysed/);
  assert.match(part.story(part.defaultKey()).rest, /of the 10 most changed files\./);
  const one = repoDataset(scan({ files: [file('README', 'other')], authors: [[0, 0, 5, 1]], others: [] }));
  assert.equal(one.stats(one.defaultKey())[1].help, '1 of 1 file (degree-of-authorship).');
});

test('the demo company counts pages apart from work items, and its headline follows the handover', () => {
  const ds = demoDataset();
  const key = ds.defaultKey();
  const items = [...ds.hops(key)].filter(([id, s]) => s.state === 'stalled' && !ds.isPage(id)).length;
  assert.equal(String(items), ds.stats(key)[0].value);
  const plan = ds.plan(key);
  const after = [...ds.hopsAfterPlan(key, plan)].filter(([id, s]) => s.state === 'stalled' && !ds.isPage(id)).length;
  assert.equal(after, ds.impact(key, plan).stalled[1]);
  assert.equal(String(after), ds.stats(key, plan)[0].value);
  assert.ok(ds.afterStory(key, plan).lead.startsWith(`After the handover, ${after} work items stall`));
  assert.match(ds.subtitle, /as of 2026-12-14/);
});
