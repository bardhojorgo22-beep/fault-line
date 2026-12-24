// Doubts found by pattern: what is read as a comment, what counts, what does not, and in what order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { commentLines, paragraphs, doubtIn, quoteFrom, messageParagraphs, makeQuoteScrubber, questionFor, findDoubts, KINDS, KEPT } from '../doubts.js';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { analyzeRepo } from '../analyze.js';
import { pkt, FLUSH, concat } from '../pkt.js';
import { buildFixture, hasGit } from './fixture.js';
import { makeScrubber } from '../../api/_lib/agent/scrub.js';
import { markdown } from '../../web/src/agent-view.js';

const said = (path, source) => commentLines(path, source).filter(l => l.text).map(l => [l.line, l.text]);
const quotes = (path, source) => paragraphs(commentLines(path, source)).map(p => quoteFrom(p)).filter(Boolean);
const kind = text => doubtIn(text)?.kind ?? null;

test('comments are read, and a comment mark inside a string is not one', () => {
  assert.deepEqual(said('a.py', 'x = "# TODO not this"  # this one\ny = 1\n  #: and this'), [[1, 'this one'], [3, 'and this']]);
  assert.deepEqual(said('a.js', 'const u = "http://hack.example"; // yes\n/* one\n * two */ const t = `\n// not this\n`;\n/** three */'), [[1, 'yes'], [2, 'one'], [3, 'two'], [6, 'three']]);
  // In Rust a lone apostrophe is a lifetime, not the start of a string.
  assert.deepEqual(said('a.rs', "fn f<'a>(x: &'a str) {} // lifetime"), [[1, 'lifetime']]);
  // A docstring is read; a triple-quoted value is not.
  assert.deepEqual(said('a.py', 'def f():\n    """Says this.\n\n    And that.\n    """\n    q = """\n    TODO: a value\n    """'), [[2, 'Says this.'], [4, 'And that.']]);
});

test('a doubt that runs over lines is quoted whole, word for word, from the line it starts on', () => {
  const source = [
    'def close():',
    '    # SelectorThread.close joins our (daemon) thread. If we do not join it',
    '    # here, we may get a deadlock during shutdown. I don\'t',
    '    # really understand why. It happens every time in CI',
    '    # but I\'ve never been able to reproduce it.',
    '    #',
    '    # It also closes the socketpair.',
  ].join('\n');
  assert.deepEqual(quotes('a.py', source), [{
    kind: 'unknown', weak: 0, ask: 'lost', line: 2,
    quote: 'If we do not join it here, we may get a deadlock during shutdown. I don\'t really understand why. It happens every time in CI but I\'ve never been able to reproduce it.',
  }]);
});

test('a mark starts its own thought, and a sentence that only points back brings the one before', () => {
  const [todo] = quotes('a.js', '// Sockets are closed here.\n// TODO: keep them for the next call.\nx();');
  assert.deepEqual([todo.kind, todo.line, todo.quote], ['todo', 2, 'TODO: keep them for the next call.']);
  const [hack] = quotes('a.py', '# The clock has a resolution of two seconds on some file systems, so a quick save is missed.\n# We set the time two seconds back to work around this.\n');
  assert.equal(hack.line, 1);
  assert.match(hack.quote, /^The clock .* work around this\.$/);
});

test('what counts, strongest kind first when two are in one note', () => {
  for (const [text, want] of [
    ["I don't really understand why this works", 'unknown'], ['We do not fully understand this race.', 'unknown'], ['Not sure why this is needed.', 'unknown'],
    ['TODO: not sure if this is right', 'unknown'], ['This leaks, and I have no idea why.', 'unknown'], ['It fails on Windows for some reason.', 'unknown'],
    ['Is this still needed?', 'unknown'], ['Unclear whether the flush matters.', 'unknown'], ['I couldn’t figure out why it hangs', 'unknown'],
    ['Workaround for a libcurl bug.', 'workaround'], ['This is a hacky way to do it.', 'workaround'], ['HACK: wait two turns', 'workaround'], ['We work around it here.', 'workaround'],
    ['FIXME this drops the last byte', 'unfinished'], ['XXX: handle auth-int.', 'unfinished'], ['XXX not implemented yet', 'unfinished'], ['UTF-8 only for now.', 'unfinished'],
    ['TODO(somebody): add a test', 'todo'], ['@todo support streams', 'todo'], ['todo: rename', 'todo'],
  ]) assert.equal(kind(text), want, text);
  assert.ok(KINDS.indexOf('unknown') < KINDS.indexOf('workaround') && KINDS.indexOf('unfinished') < KINDS.indexOf('todo'));
});

test('the question fits what was admitted', () => {
  for (const [text, want] of [["I don't understand why it hangs", 'lost'], ['Not sure why this is needed.', 'cause'], ['Not sure this is right.', 'unsure'],
    ['Fails for some reason.', 'cause'], ['This seems to work.', 'confirm'], ['A hack.', 'workaround'], ['TODO: more', 'todo']]) assert.equal(doubtIn(text).ask, want, text);
});

test('false positives stay out', () => {
  for (const text of [
    'Written at a hackathon.', 'See the hackathons page.', 'Found on Hacker News.', 'Regenerate with hack/update.sh.', 'Uses the Hack-Regular.ttf font.',
    'A simple todo list app.', 'The TODO list example.', 'TodoMVC in forty lines.', 'Call todo() when done.', 'The "TODO" tag is stripped.', 'Set `XXX` to your key.',
    'Format: XXX-XXXX', 'Mask with 0xXXX.', 'See http://xxx.example.com/hack for details.', 'Domains like XXX.example.com match.',
    'If you are not sure which one to use, pass None.', 'When in doubt or if unsure, leave it unset.', 'Make sure the socket is closed.',
    'This is not a hack.', 'Done without any workarounds.', 'If we don\'t know why the peer closed, report it.', 'Clients that understand gzip get it.',
    'We could be shacking up.', 'Copyright notice: not sure of anything.',
  ]) assert.equal(quoteFrom([{ line: 1, text }]), null, text);
});

test('a commit message that closes a doubt is not one that leaves it open', () => {
  const commit = (text, more) => doubtIn(text, { commit: true, ...more })?.kind ?? null;
  for (const text of ['Remove the workaround for Python 2.', 'Drop an old hack', 'This removes the need to work around the default loop.', 'Fix TODO in the parser',
    'The limit was there to work around a bug that has since been fixed.', 'That commit was a workaround for old versions.']) assert.equal(commit(text), null, text);
  assert.equal(commit('Add a workaround for a bug in libcurl'), 'workaround');
  assert.equal(commit('Removes some hacks, but introduces another hack.'), 'workaround');
  assert.equal(commit('Revert "Temporarily pin the compiler"', { revert: true }), null);
  assert.equal(commit('Not sure why this started happening.'), 'unknown');
});

test('a commit message: the subject, then paragraphs, without trailers and quoted text', () => {
  const got = messageParagraphs('Work around an odd error (which causes\nan endless loop)\n\nBody one.\n> I am not sure\n\n* a bullet\n\nCo-authored-by: A Person <a@b.co>');
  assert.deepEqual(got.map(p => p.map(l => l.text).join(' ')), ['Work around an odd error (which causes an endless loop)', 'Body one.', 'a bullet']);
});

test('names, handles and addresses are taken out of a quote; tags and issue numbers stay', () => {
  const people = [{ label: 'Contributor 2', names: ['Grace Hopper'], handles: ['amazingrace'], mailboxes: [] }];
  const hide = makeQuoteScrubber(makeScrubber(people), people);
  assert.equal(hide('TODO(someone): ask @otherdev, Hopper or Grace Hopper (grace@example.org)'), 'TODO([person]): ask @[person], [person] or Contributor 2 ([email])');
  assert.equal(hide('TODO(#123) FIXME(py38) XXX-jdoe: see @param and @property'), 'TODO(#123) FIXME(py38) XXX-[person]: see @param and @property');
});

// Contributor 1 is leaving. The history numbers people its own way (7 and 3), which `order` turns into the scan's.
const file = (p, k = 'code') => ({ p, k, t: 3, r: 1, d: 3 });
const commit = (sha, message) => [sha, { type: 'commit', data: Buffer.from(`tree x\nauthor A <a@b.co> 1700000000 +0000\n\n${message}\n`) }];
const entry = (sha, who, path = 'src/a.py', ts = 1700000000) => ({ sha, who, ts, changes: [[path, 'M']] });
const scan = {
  people: [{ label: 'Contributor 1' }, { label: 'Contributor 2' }],
  files: [file('src/a.py'), file('src/shared.py'), file('test/b.py', 'test')],
  authors: [[0, 0, 4, 1], [1, 0, 4, 1], [1, 1, 4, 1], [2, 0, 4, 1]],
  others: [],
  deps: [],
  fetch: { sourcesTruncated: false },
};
const contents = new Map([
  ['src/a.py', '# TODO: tidy this.\nx = 1\n# This is a hack for the old parser.\ny = 2\n# TODO: tidy this.\n'],
  ['src/shared.py', '# Not sure why. Two people hold this file, so it is nobody’s alone.\n'],
  ['test/b.py', '# I don\'t know why this sleeps.\n'],
]);
const walk = {
  files: new Map([['src/a.py', { changes: new Map([[7, 3]]) }], ['test/b.py', { changes: new Map([[7, 2], [3, 1]]) }]]),
  log: [
    entry('aaaaaaa1', 7), entry('bbbbbbb2', 3), entry('ccccccc3', 7, 'gone.py'), entry('ddddddd4', 7, 'src/a.py', 1600000000),
    entry('eeeeeee5', 3, 'src/a.py'),
  ],
};
const objects = new Map([
  commit('aaaaaaa1', 'Speed up the parser\n\nI am not sure this is safe with threads.'),
  commit('bbbbbbb2', 'Not sure about this either, says somebody else'),
  commit('ccccccc3', 'Not sure about a file that is gone'),
  commit('ddddddd4', 'Add a temporary fix for the loop'),
  commit('eeeeeee5', 'Revert "Add a temporary fix for the loop"'),
]);
const found = () => findDoubts({ scan, walk, order: [7, 3], objects, contents, who: 0 });

test('only their files and their commits; admissions first, TODOs last, each once', () => {
  const d = found();
  assert.deepEqual(d.items.map(x => [x.kind, x.type, x.path ?? x.sha, x.line ?? x.date, x.others]), [
    ['unknown', 'comment', 'test/b.py', 1, 1],
    ['unknown', 'commit', 'aaaaaaa', '2023-11-14', undefined],
    ['workaround', 'comment', 'src/a.py', 3, 0],
    ['todo', 'comment', 'src/a.py', 1, 0],
  ]);
  assert.deepEqual([d.found, d.counts], [4, { unknown: 2, workaround: 1, unfinished: 0, todo: 1 }]);
  assert.deepEqual(d.read, { files: 2, soleFiles: 2, commits: 2, partial: false });
  assert.equal(d.items[1].quote, 'I am not sure this is safe with threads.');
  assert.match(d.items[0].question, /^About line 1 of `test\/b\.py`: what made you unsure|^About line 1 of `test\/b\.py`: did you ever find the cause/);
  assert.match(d.items[1].question, /^About commit aaaaaaa: /);
  assert.equal(questionFor({ type: 'comment', path: 'x', line: 2, kind: 'unknown', ask: 'confirm' }), 'About line 2 of `x`: was this ever confirmed, and what breaks if it turns out to be wrong?');
  assert.equal(findDoubts({ scan, walk, order: [7, 3], objects, contents, who: 0, kept: 1 }).items.length, 1);
  // A scan that read no sources says so.
  assert.equal(findDoubts({ scan, walk, order: [7, 3], objects, contents: null, who: 0 }).read.files, 0);
});

const run = {
  repo: 'octo/open', head: 'a'.repeat(40), person: 'Contributor 1', inactive: false, soleFiles: 2, files: 3, models: ['m'], traceId: 't', checks: [{}],
  brief: { summary: 's', successor: null, at_risk: [], how_it_works: [], questions: [] },
};

test('the downloaded file lists them with their links and questions, and keeps a quote inside code', () => {
  const md = markdown({ ...run, doubts: found() });
  assert.match(md, /## Doubts left in their files and commits/);
  assert.match(md, /Found by the program, not the model/);
  assert.match(md, /\*\*Not understood\*\*, \[test\/b\.py:1\]\(https:\/\/github\.com\/octo\/open\/blob\/a{40}\/test\/b\.py#L1\): `I don't know why this sleeps\.`/);
  assert.match(md, /\[commit aaaaaaa\]\(https:\/\/github\.com\/octo\/open\/commit\/aaaaaaa\)/);
  assert.match(md, /Ask them: Did you ever find the cause/);
  assert.match(md, /One other person has changed this file too, so first ask whether they wrote this\./);
  assert.match(md, /The history shows nobody else changing this file\./);
  assert.ok(!markdown(run).includes('Doubts left in their files and commits'), 'a run saved without the search has no section');
  const none = markdown({ ...run, doubts: findDoubts({ scan, walk: { ...walk, log: [] }, order: [7, 3], objects, contents: new Map(), who: 0 }) });
  assert.match(none, /None found\./);
});

test('every saved run carries its doubts, from the same files the brief counted', () => {
  const dir = fileURLToPath(new URL('../../web/public/agent-runs/', import.meta.url));
  const names = readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.trace.json') && f !== 'index.json');
  assert.ok(names.length >= 5);
  for (const name of names) {
    const saved = JSON.parse(readFileSync(dir + name, 'utf8'));
    const d = saved.doubts;
    assert.equal(d?.read.soleFiles, saved.soleFiles, name);
    assert.equal(d.items.length, Math.min(KEPT, d.found), name);
    assert.equal(Object.values(d.counts).reduce((a, b) => a + b, 0), d.found, name);
    assert.equal(new Set(d.items.map(x => x.quote)).size, d.items.length, name);
    for (const x of d.items) {
      assert.ok(x.quote && x.question && KINDS.includes(x.kind), name);
      assert.ok(x.type === 'commit' ? /^[0-9a-f]{7}$/.test(x.sha) : x.path && x.line > 0, name);
      assert.ok(!/[\w.+-]+@[\w-]+\.\w+/.test(x.quote), name);
    }
  }
});

test('a scan hands over the source files it read, so that the search costs no request of its own', { skip: !hasGit() && 'git is not available' }, async () => {
  const fx = buildFixture();
  writeFileSync(`${fx.dir}/src/c.js`, 'export const b = 1; // FIXME: rounds the wrong way\n');
  fx.git(['add', '-A']);
  fx.git(['commit', '-q', '-m', 'I am not sure this rounds right']);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fx.dir }).toString().trim();
  const pack = fx.git(['pack-objects', '-q', '--stdout', '--revs', '--delta-base-offset'], 'ada', `${head}\n`); // with the file contents
  let requests = 0;
  const fetchImpl = async (url, init) => {
    requests++;
    if (Buffer.from(init.body).includes('command=ls-refs')) return new Response(concat([pkt(`${head} HEAD symref-target:refs/heads/main\n`), FLUSH]));
    const parts = [pkt('packfile\n')];
    for (let i = 0; i < pack.length; i += 60000) parts.push(pkt(Buffer.concat([Buffer.from([1]), pack.subarray(i, i + 60000)])));
    return new Response(concat([...parts, FLUSH]));
  };
  let seen;
  const result = await analyzeRepo({ owner: 'octo', repo: 'open' }, { fetchImpl, inspect: x => { seen = x; } });
  const before = requests;
  const d = findDoubts({ scan: result, ...seen, who: 0 }); // Contributor 1 is Ada
  assert.equal(requests, before);
  assert.ok(d.read.files > 30 && !d.read.partial, `${d.read.files} files read`);
  assert.deepEqual(d.items.map(x => [x.kind, x.type, x.quote]), [['unknown', 'commit', 'I am not sure this rounds right'], ['unfinished', 'comment', 'FIXME: rounds the wrong way']]);
});
