// The risk ranking and the first week, worked out by hand on an invented repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { holdings, citedPaths, riskScore, kindOf } from '../holdings.js';
import { week, whyRanked, ownerPath } from '../../web/src/week.js';
import { markdown } from '../../web/src/agent-view.js';

// Contributor 1 is leaving, Contributor 2 is active, Contributor 3 is not. The history numbers people its own way
// (7, 3 and 9), which `order` turns into the scan's.
const FILES = ['src/core.js', 'src/util.js', 'test/core.test.js', 'examples/demo.js', 'src/shared.js', 'docs/guide.md', 'eslint.config.js'];
const file = (p, k, t, r) => ({ p, k, t, r, d: 3 });
const scan = {
  people: [{ label: 'Contributor 1' }, { label: 'Contributor 2' }, { label: 'Contributor 3', inactive: true }],
  files: [file(FILES[0], 'code', 20, 12), file(FILES[1], 'code', 5, 2), file(FILES[2], 'test', 4, 4), file(FILES[3], 'code', 3, 3),
    file(FILES[4], 'code', 9, 9), file(FILES[5], 'docs', 8, 1), file(FILES[6], 'code', 2, 2)],
  authors: [...FILES.map((_, i) => [i, 0, 4, 1]), [4, 1, 4, 1]], // shared.js has two authors, so nobody holds it alone
  others: [],
  deps: [[1, 0], [2, 0], [4, 0], [0, 1]],
  depsInfo: {},
  fetch: { sourcesTruncated: false },
};
const history = [{ 7: 15, 3: 5 }, { 7: 5 }, { 7: 2, 3: 2 }, { 7: 3 }, { 7: 4, 3: 5 }, { 7: 1, 9: 7 }, { 7: 2 }];
const walk = { files: new Map(history.map((c, i) => [FILES[i], { changes: new Map(Object.entries(c).map(([p, n]) => [Number(p), n])) }])) };
const order = [7, 3, 9];

test('the ranking: points by hand', () => {
  const held = holdings(scan, walk, order, 0);
  assert.deepEqual(held.files.map(f => [f.rank, f.path, f.score]), [
    // 3 files import it (6) + 12 changes this year, of which 10 count (10); Contributor 2 knows it (0)
    [1, 'src/core.js', 16],
    // 1 file imports it (2) + 2 changes + nobody else ever changed it (8)
    [2, 'src/util.js', 12],
    // 4 changes + barely known, at most twice by another (4) = 8, and a test counts 0.4
    [3, 'test/core.test.js', 3.2],
    // 2 changes + nobody else (8) = 10, and a tool's settings file counts as configuration, 0.3
    [4, 'eslint.config.js', 3],
    // 3 changes + nobody else (8) = 11, and an example counts 0.2
    [5, 'examples/demo.js', 2.2],
    // 1 change + the one other person is gone (4) = 5, and documentation counts 0.2
    [6, 'docs/guide.md', 1],
  ]);
  assert.equal(held.total, 6);
  assert.equal(held.alone, 3); // util.js, demo.js, eslint.config.js
  assert.equal(held.importsRead, true);
  assert.equal(held.folderCount, 5);
  assert.deepEqual(held.folders, [{ folder: 'src', files: 2 }, { folder: '(root)', files: 1 }, { folder: 'docs', files: 1 }, { folder: 'examples', files: 1 }]);
  assert.deepEqual(held.files[0].second, { contributor: 'Contributor 2', changes: 5 });
  assert.equal(held.files[5].others, 1);
  assert.equal(held.files[5].second, null); // the one other person has gone
  assert.equal(holdings({ ...scan, fetch: { sourcesTruncated: true } }, walk, order, 0).importsRead, false);
});

test('the ranking: only the top is kept, plus the files a brief talks about, each with its own rank', () => {
  const brief = { at_risk: [{ citations: [{ type: 'file', path: 'docs/guide.md' }, { type: 'commit', sha: 'abc1234' }] }], how_it_works: [], questions: [] };
  assert.deepEqual(citedPaths(brief), ['docs/guide.md']);
  assert.deepEqual(holdings(scan, walk, order, 0, { top: 2, include: citedPaths(brief) }).files.map(f => f.rank), [1, 2, 6]);
});

test('the ranking: caps and kinds', () => {
  const all = { kind: 'code', importedBy: 500, changesYear: 500, others: 0, best: 0 };
  assert.equal(riskScore(all), 38); // 20 + 10 + 8
  assert.equal(riskScore({ ...all, others: 4, best: 2 }), 34);
  assert.equal(riskScore({ ...all, others: 4, best: 3 }), 30);
  assert.equal(kindOf({ p: 'benchmarks/run.py', k: 'code' }), 'example');
  assert.equal(kindOf({ p: 'web/vite.config.ts', k: 'code' }), 'config');
  assert.equal(kindOf({ p: 'src/config.py', k: 'code' }), 'code');
});

test('why a file stands where it does, in plain words', () => {
  const words = f => whyRanked({ kind: 'code', importedBy: 0, changesYear: 0, others: 0, second: null, ...f }).join('; ');
  assert.equal(words({ importedBy: 6, changesYear: 9 }), 'nobody else has ever changed it; 6 files import it; changed 9 times in the last year');
  assert.equal(words({ importedBy: 1, changesYear: 1, others: 2 }), '2 other people have changed it, none still active; 1 file imports it; changed once in the last year');
  assert.equal(words({ others: 3, second: { contributor: 'Contributor 4', changes: 2 } }), 'no other active person has changed it more than twice; not changed in the last year');
  assert.equal(words({ others: 3, changesYear: 2, second: { contributor: 'Contributor 4', changes: 7 }, kind: 'test' }),
    'Contributor 4 has also changed it 7 times; changed twice in the last year; a test file, so it counts for less');
});

const cite = path => ({ type: 'file', path, line: 3, quote: 'x' });
const commit = { type: 'commit', sha: 'abc1234', subject: 'fix it' };
const held = holdings(scan, walk, order, 0, { top: 3 });
const run = {
  repo: 'octo/open', head: 'a'.repeat(40), person: 'Contributor 1', inactive: false, soleFiles: 6, files: 7, models: ['m'], traceId: 't', checks: [{}],
  holdings: held,
  brief: {
    summary: 's', successor: null,
    at_risk: [{ claim: 'Util keeps the order.', citations: [cite('src/util.js')], support: 'shown' }],
    how_it_works: [{ claim: 'Core starts first.', citations: [cite('src/core.js')], support: 'partly' }, { claim: 'A commit changed the rule.', citations: [commit] }],
    questions: [{ question: 'Why does the test sleep?', citations: [cite('test/core.test.js')] }, { question: 'Why was it reverted?', citations: [commit] }],
  },
};

test('the first week: two files a day, claims and questions beside their files, then one change and the gaps', () => {
  const plan = week(run);
  assert.deepEqual(plan.days.map(d => [d.day, d.files.map(f => f.path), d.claims.map(c => c.claim), d.asks.map(q => q.question)]), [
    ['Monday', ['src/core.js', 'src/util.js'], ['Util keeps the order.', 'Core starts first.'], ['Why was it reverted?']], // a question about no file is asked early
    ['Tuesday', ['test/core.test.js'], [], ['Why does the test sleep?']],
  ]);
  assert.deepEqual(plan.days[0].files.map(f => f.inBrief), [true, true]);
  assert.deepEqual(plan.rest.map(c => c.claim), ['A commit changed the rule.']);
  // A risk its quotes show in full comes before a higher file's partly shown description.
  assert.deepEqual([plan.change.day, plan.change.path, plan.change.claim.claim], ['Wednesday', 'src/util.js', 'Util keeps the order.']);
  assert.equal(plan.wrap.day, 'Thursday');
});

test('the first week: the program adds no claim of its own, and its own questions are marked', () => {
  const empty = { ...run, brief: { at_risk: [], how_it_works: [], questions: [] } };
  const plan = week(empty);
  assert.deepEqual(plan.days.flatMap(d => d.claims), []);
  assert.deepEqual(plan.days.map(d => d.asks.map(q => [q.standard, q.question])), [
    [[true, 'What would you check before changing `src/core.js`?']],
    [[true, 'What did you try in `test/core.test.js` that did not work?']],
  ]);
  assert.deepEqual(plan.days[0].files.map(f => f.inBrief), [false, false]);
  assert.deepEqual([plan.change.claim, plan.change.path], [null, 'src/core.js']);
  assert.equal(week({ ...run, holdings: undefined }), null); // a run without a ranking has no plan
});

test('the downloaded file: ranking, week and reviewer lines, with the model’s words still cited', () => {
  const md = markdown(run);
  assert.match(md, /## What Contributor 1 holds alone, riskiest first/);
  assert.match(md, /1\. `src\/core\.js`: Contributor 2 has also changed it 5 times; 3 files import it; changed 12 times in the last year\./);
  assert.match(md, /### Monday: read and ask/);
  assert.match(md, /Util keeps the order\. \(\[src\/util\.js:3\]\(https:\/\/github\.com\/octo\/open\/blob\//);
  assert.match(md, /Core starts first\. _\(the quotes show only part of this\)_/);
  assert.match(md, /# \/src\/core\.js @OWNER_HANDLE/);
  assert.ok(!/^\/.*@OWNER/m.test(md), 'every reviewer line waits to be filled in');
  assert.match(md, /Have Contributor 1 review it/);
  const gone = markdown({ ...run, inactive: true });
  assert.match(gone, /If Contributor 1 can still be reached, ask them/);
  assert.ok(!/Have Contributor 1 review/.test(gone));
  assert.ok(!markdown({ ...run, holdings: undefined }).includes('riskiest first'));
});

test('a path from a repository cannot break out of the downloaded file', () => {
  const bad = 'src/a`b](x)<img>\n# Head.js';
  const hostile = { ...run, holdings: { ...held, files: [{ ...held.files[0], path: bad }] }, brief: { at_risk: [], how_it_works: [], questions: [] } };
  const md = markdown(hostile);
  assert.ok(!/^# Head/m.test(md));
  assert.ok(md.includes('`` src/a`b](x)<img> # Head.js ``'), 'it stays inside a code span');
  assert.equal(ownerPath('app/[slug]/page.js'), null);
  assert.equal(ownerPath('a\nb'), null);
  assert.equal(ownerPath('my dir/a.js'), '/my\\ dir/a.js');
});

test('every saved run carries a ranking that agrees with its own counts, and yields a week', () => {
  const dir = fileURLToPath(new URL('../../web/public/agent-runs/', import.meta.url));
  const names = readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.trace.json') && f !== 'index.json');
  assert.ok(names.length >= 5);
  for (const name of names) {
    const saved = JSON.parse(readFileSync(dir + name, 'utf8'));
    assert.equal(saved.holdings?.total, saved.soleFiles, name);
    assert.ok(saved.holdings.files.length >= 6, name);
    const plan = week(saved);
    assert.equal(plan.days.length, 3, name);
    // Every claim and question of the brief has a place in the week.
    const claims = saved.brief.at_risk.length + saved.brief.how_it_works.length;
    assert.equal(plan.days.reduce((n, d) => n + d.claims.length, 0) + plan.rest.length, claims, name);
    assert.equal(plan.days.flatMap(d => d.asks).filter(q => !q.standard).length, saved.brief.questions.length, name);
  }
});
