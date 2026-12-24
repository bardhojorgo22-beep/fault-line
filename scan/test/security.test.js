// One test or more for each hole closed after the security review of 23 Dec 2026. Each slow case took seconds at the
// size used here (and hours at the sizes a repository may hold) before it was fixed. Everything is faked or made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pySpecifiers, javaSpecifiers, rubySpecifiers, resolveDeps } from '../imports.js';
import { parseCommit, listFiles, diffTrees, makeTreeReader, TreeTooLarge, TREE_LIMITS } from '../history.js';
import { parseMailmap } from '../identity.js';
import { timeline } from '../timeline.js';
import { analyzeRepo } from '../analyze.js';
import { parseRepo } from '../repo-url.js';
import { doubtIn, quoteFrom, findDoubts, MESSAGE_LIMIT } from '../doubts.js';
import { pkt, FLUSH, concat } from '../pkt.js';
import { buildFixture, hasGit, PEOPLE } from './fixture.js';
import { makeEvidence, isCaution, isReason, isDefinition } from '../../api/_lib/agent/evidence.js';
import { checkBrief } from '../../api/_lib/agent/check.js';
import { printed, insideOf } from '../../api/_lib/agent/lines.js';
import { makeScrubber } from '../../api/_lib/agent/scrub.js';
import { makeGuard, makeTicket, solves } from '../../api/_lib/agent/guard.js';
import { signFollow, openFollow } from '../../api/_lib/agent/follow.js';
import { resetPacing } from '../../api/_lib/agent/run.js';
import { startSentry, flushSentry } from '../../api/_lib/agent/sentry.js';
import { runFor, traced } from '../../api/agent.js';
import scan, { admitScan, SCANS_PER_HOUR } from '../../api/scan.js';
import { rewrite } from '../../api/tunnel.js';

const quick = (label, run, ms = 2000) => {
  const t0 = Date.now();
  const out = run();
  assert.ok(Date.now() - t0 < ms, `${label} took ${Date.now() - t0} ms`);
  return out;
};
const spaces = n => ' '.repeat(n);
/** A repeatable stream of short lines made of the given pieces. */
function* lines(pieces, count, longest = 9) {
  let seed = 7;
  const next = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < count; i++) yield Array.from({ length: next(longest) }, () => pieces[next(pieces.length)]).join('');
}

// ---- slow patterns ----------------------------------------------------------------------------------------------

test('import lines that almost match are read in a moment', () => {
  for (const [name, read, text] of [
    ['python import', pySpecifiers, `import${spaces(100_000)}!`],
    ['python from', pySpecifiers, `from${spaces(100_000)}!`],
    ['python "as"', pySpecifiers, `import a${spaces(100_000)}b`],
    ['python "as" after from', pySpecifiers, `from a import b${spaces(100_000)}c`],
    ['java', javaSpecifiers, `import a${spaces(100_000)}!`],
    ['ruby', rubySpecifiers, `require${spaces(200_000)}!`],
  ]) quick(name, () => read(text));
});

test('the rewritten Java and Ruby patterns find what the old ones found', () => {
  const oldJava = /^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+)[ \t]*;?[ \t\r]*$/gm;
  const oldRuby = /^[ \t]*(require_relative|require)[ \t]*\(?[ \t]*['"]([^'"\n]+)['"]/gm;
  for (const s of lines(['import', ' ', ' ', '\t', '\r', '\n', 'static', 'a', '.', ';', 'x'], 4000, 12)) {
    assert.deepEqual(javaSpecifiers(`import ${s}`), [...`import ${s}`.matchAll(oldJava)].map(m => m[1]), JSON.stringify(s));
  }
  for (const s of lines(['require', '_relative', ' ', ' ', '\t', '(', '"', "'", 'a', '\n'], 4000, 12)) {
    assert.deepEqual(rubySpecifiers(`require${s}`).map(x => x.spec), [...`require${s}`.matchAll(oldRuby)].map(m => m[2]), JSON.stringify(s));
  }
});

test('a very long dotted name, or thousands of files with one name, do not stall the imports', () => {
  const one = (lang, path, src) => quick(`${lang} segments`, () => resolveDeps([{ p: path, l: lang }], new Map([[path, src]])));
  one('Java', 'A.java', `import ${'a.'.repeat(100_000)}b;\n`);
  one('Rust', 'a.rs', `use crate::${'a::'.repeat(100_000)}b;\n`);
  const files = Array.from({ length: 6000 }, (_, i) => ({ p: `p${i}/n/__init__.py`, l: 'Python', w: 1 }))
    .concat({ p: 'only/here/__init__.py', l: 'Python', w: 1 }, { p: 'x.py', l: 'Python', w: 1 });
  const src = `${Array.from({ length: 20_000 }, (_, i) => `from q${i} import n\n`).join('')}import only.here\nimport p7.n\nimport n\n`;
  const { deps } = quick('same-named files', () => resolveDeps(files, new Map([['x.py', src]])));
  // A file is linked only when the import can mean one file: "only.here" and "p7.n" can, "n" alone does not.
  assert.deepEqual(deps.map(([, to]) => files[to].p).sort(), ['only/here/__init__.py', 'p7/n/__init__.py']);
});

test('many Python imports from many deep folders are looked up in a moment', () => {
  const deep = 'd/'.repeat(30);
  const files = Array.from({ length: 600 }, (_, i) => ({ p: `${deep}m${i}/a.py`, l: 'Python', w: 1 }));
  const src = Array.from({ length: 300 }, (_, i) => `import m${i}.a\nfrom nowhere${i} import n\n`).join('');
  const { deps } = quick('deep folders', () => resolveDeps(files, new Map(files.map(f => [f.p, src]))), 4000);
  assert.ok(deps.length > 0);
});

const author = line => parseCommit(Buffer.from(`tree x\nauthor ${line}\n\nm`));

test('an author line full of "<" is read in a moment, and every author line as before', () => {
  quick('author', () => author(`${'<'.repeat(200_000)} 1 +0000`));
  assert.deepEqual(author('Ada Synthetic <ada@x.test> 1700000000 +0100'), { tree: 'x', parents: [], name: 'Ada Synthetic', email: 'ada@x.test', ts: 1700000000 });
  const old = /^(.*?) ?<([^>]*)> (\d+) ([+-]\d{4})$/;
  for (const s of lines(['a', ' ', ' ', '<', '>', '@', '1', ' +0100', '> 5 -0700', ' <b@c>', '\r', '\u2028'], 20_000, 10)) {
    const m = s.match(old);
    const got = author(s);
    assert.deepEqual([got.name, got.email, got.ts], m ? [m[1], m[2], +m[3]] : ['', '', 0], JSON.stringify(s));
  }
});

test('a long mailmap comment in a CRLF file is read in a moment', () => {
  const map = quick('mailmap', () => parseMailmap(`Proper <p@x.test> <o@x.test> # was <other@x.test>\r\n${'#'.repeat(200_000)}\r\n`));
  assert.deepEqual(map('n', 'o@x.test'), { name: 'Proper', email: 'p@x.test' });
});

test('a long line of comment marks does not stall the comment notes, which pick the same lines as before', () => {
  for (const unit of ['#', '//', '/*', '# x ', ' *']) quick(unit, () => { const s = unit.repeat(200_000 / unit.length); isCaution(s); isReason(s); isDefinition('a.js', s); });
  const words = 'note|warning|important|hack|workaround|xxx|fixme|todo|careful|beware|because|otherwise|legacy|compat|deprecated';
  const oldCaution = new RegExp(`(#|//|/\\*|^\\s*\\*)\\s?.*\\b(${words})\\b`, 'i');
  const oldReason = new RegExp(`(#|//|/\\*|^\\s*\\*)\\s?.*\\b(${words}|must|avoid|don'?t|cannot|needed|required|prevent|instead|unless)\\b|^\\s*\\.\\. (note|warning|deprecated|versionchanged)::`, 'i');
  for (const s of lines(['#', '//', '/*', '*', ' ', ' ', 'note', 'x', 'unless', '/', 'must', '_', '.. ', '::', "don't"], 50_000, 8)) {
    assert.equal(isCaution(s), oldCaution.test(s), JSON.stringify(s));
    assert.equal(isReason(s), oldReason.test(s), JSON.stringify(s));
  }
});

test('finishing a quoted sentence is quick on a line with a long run of spaces', () => {
  const file = [`# some words here that go on.${spaces(200_000)}x`];
  quick('ENDED', () => printed(file, new Set([1]), 1, 1, 'a.py'));
  for (const unit of ['/*', '"""', "'", '`', '\\"', '<!--', '/* */']) for (const type of ['js', 'py', 'md']) quick(unit, () => insideOf(Array(20).fill(unit.repeat(20_000)), `a.${type}`));
  assert.equal(printed(['# The cache is kept', '# for one minute. */'], new Set([1, 2]), 1, 1, 'a.js').quote, '# The cache is kept for one minute. */');
});

// ---- doubts: comments and commit messages -----------------------------------------------------------------------

test('a commit message of any size is searched in bounded time', () => {
  const run = spaces(1_000_000);
  quick('spaces before nothing', () => quoteFrom([{ line: 1, text: `TODO x${run}y` }]));
  quick('a doubt then spaces', () => doubtIn(`I don't understand why${run}!`));
  // Through the search itself: only the start of each message is read.
  const message = `tidy\n\n${'word '.repeat(MESSAGE_LIMIT)}TODO: this is past the part that is read.`;
  const commit = Buffer.from(`tree x\n\n${message}`);
  const found = findDoubts({
    scan: { files: [{ p: 'a.js', k: 'code', t: 1, r: 1 }], authors: [[0, 0, 1, 1]], others: [], deps: [], people: [{}] },
    walk: { log: [{ sha: 'abcdef1234', who: 0, ts: 1, changes: [['a.js', 'M']] }], files: new Map() },
    order: [0], objects: new Map([['abcdef1234', { data: commit }]]), contents: new Map(), who: 0,
  });
  assert.deepEqual([found.read.commits, found.found], [1, 0]);
});

// ---- ceilings ---------------------------------------------------------------------------------------------------

const hex = i => i.toString(16).padStart(40, '0');
const entry = (mode, name, sha) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(sha, 'hex')]);
/** Seven small trees that list one another: ten million files. */
function bomb() {
  const objects = new Map([[hex(1), { type: 'tree', data: Buffer.concat(Array.from({ length: 10 }, (_, i) => entry('100644', `f${i}`, hex(99)))) }]]);
  for (let d = 2; d <= 7; d++) objects.set(hex(d), { type: 'tree', data: Buffer.concat(Array.from({ length: 10 }, (_, i) => entry('40000', `d${i}`, hex(d - 1)))) });
  return { read: makeTreeReader(objects), root: hex(7) };
}

test('a few trees that stand for millions of files are refused, not expanded', () => {
  const { read, root } = bomb();
  assert.throws(() => quick('listing', () => listFiles(read, root), 8000), TreeTooLarge);
  assert.throws(() => quick('diff', () => diffTrees(read, null, root), 8000), TreeTooLarge);
});

async function gitHub(fx) {
  const head = fx.head;
  return async (url, init) => {
    if (Buffer.from(init.body).includes('command=ls-refs')) return new Response(concat([pkt(`${head} HEAD symref-target:refs/heads/main\n`), FLUSH]));
    return new Response(concat([pkt('packfile\n'), pkt(Buffer.concat([Buffer.from([1]), fx.pack])), FLUSH]));
  };
}

test('a scan past a ceiling says so in words', { skip: !hasGit() && 'git is not available' }, async () => {
  const fx = buildFixture();
  for (const limit of ['listed', 'walked']) {
    const before = TREE_LIMITS[limit];
    TREE_LIMITS[limit] = 5;
    try {
      await assert.rejects(analyzeRepo({ owner: 'o', repo: 'r' }, { fetchImpl: await gitHub(fx), imports: false }), { code: 'too_large', message: /more files and folders/ });
    } finally { TREE_LIMITS[limit] = before; }
  }
});

test('one commit dated far ahead does not ask for thousands of years', () => {
  const rows = quick('timeline', () => timeline([{ ts: 1.6e9, who: 0, changes: [['a.js', 'A']] }, { ts: 4e11, who: 0, changes: [['a.js', 'M']] }]));
  assert.equal(rows.length, 1); // the impossible date adds no year at all
  assert.equal(rows.at(-1).files, 1);
});

test('"..git" is not a repository name', () => {
  for (const s of ['o/..git.git', 'o/...git.git', 'o/.git.git']) assert.equal(parseRepo(s), null, s);
  assert.deepEqual(parseRepo('o/a.git'), { owner: 'o', repo: 'a' });
});

// ---- the public scan --------------------------------------------------------------------------------------------

async function ask(headers, url = '/api/scan?repo=a/b') {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, write(s) { this.body += s; }, end(s = '') { this.body += s; }, on() {} };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 404 });
  try { await scan({ url, method: 'GET', headers, socket: {} }, res); } finally { globalThis.fetch = real; }
  return res;
}

test('one visitor gets so many scans an hour and is told when to come back; others are not affected', async () => {
  const me = { 'x-real-ip': '198.51.100.1' };
  for (let i = 0; i < SCANS_PER_HOUR; i++) assert.equal((await ask(me)).statusCode, 200, `scan ${i + 1}`);
  const no = await ask(me);
  assert.equal(no.statusCode, 429);
  assert.equal(JSON.parse(no.body).code, 'rate_limited');
  assert.match(JSON.parse(no.body).message, /60 repositories in the last hour.*Try again in 60 minutes.*examples/s);
  assert.equal((await ask({ 'x-real-ip': '198.51.100.2' })).statusCode, 200);
  assert.equal((await ask(me, '/api/scan?repo=nonsense')).statusCode, 400); // what was never a scan is not counted
  const t = Date.UTC(2026, 11, 23);
  for (let i = 0; i < SCANS_PER_HOUR; i++) assert.equal(admitScan('later', t), null);
  assert.equal(admitScan('later', t + 30 * 60_000).status, 429);
  assert.equal(admitScan('later', t + 61 * 60_000), null);
});

test('another site cannot make its visitors’ browsers scan, but a clicked link still opens', async () => {
  const from = dest => ask({ 'x-real-ip': '198.51.100.3', 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': dest });
  for (const dest of ['image', 'empty', 'script', 'iframe']) assert.equal((await from(dest)).statusCode, 403, dest);
  assert.equal((await from('document')).statusCode, 200);
});

// ---- tickets and tokens -----------------------------------------------------------------------------------------

test('a ticket cannot be spelled another way and used again', () => {
  const guard = makeGuard({ perHour: 100, perDay: 100, perVisitorDay: 100, difficulty: 4 });
  const ticket = makeTicket('s', 'me');
  const admit = t => { let n = 0; while (!solves(t, String(n), 4)) n++; const no = guard.admit({ secret: 's', who: 'me', ticket: t, solution: String(n) }); if (!no) guard.done(); return no?.code ?? 'in'; };
  assert.deepEqual([ticket, ticket, `${ticket}.1`, `${ticket}.`].map(admit), ['in', 'ticket', 'ticket', 'ticket']);
});

test('a signature with a two-byte character is refused, not thrown on', () => {
  const ticket = makeTicket('s', 'me');
  assert.equal(makeGuard().admit({ secret: 's', who: 'me', ticket: `${ticket.slice(0, -1)}é`, solution: '1' }).code, 'ticket');
  assert.equal(openFollow('s', `abc.${'é'.repeat(43)}`), null);
  const token = signFollow('s', { repo: 'o/r', head: 'a', conversationId: 'c', brief: { at_risk: [], how_it_works: [] } }, 'c1');
  assert.equal(openFollow('s', token).repo, 'o/r');
  assert.equal(openFollow('s', `${token.slice(0, -1)}é`), null);
});

// ---- the tunnel -------------------------------------------------------------------------------------------------

test('a stranger cannot put words into Sentry through any field the tunnel keeps', () => {
  const words = 'buy_this_now';
  const value = { value: words, type: words, unit: words };
  const names = ['sentry.origin', 'sentry.source', 'sentry.span.source', 'sentry.sample_rate', 'sentry.segment.id', 'sentry.sdk.name', 'sentry.sdk.version', 'fault_line.follow_up', 'fault_line.person'];
  const attributes = Object.fromEntries(names.map(k => [k, value]));
  const ids = { trace_id: 'a'.repeat(32), span_id: 'b'.repeat(16) };
  const fields = { status: `${words}!`, origin: words.toUpperCase(), platform: words, parent_span_id: words, start_timestamp: words, end_timestamp: words, timestamp: words, is_segment: words, event_id: words };
  const envelope = (header, payload) => Buffer.from(['{}', JSON.stringify(header), JSON.stringify(payload)].join('\n'));
  const dsn = 'https://k@o1.ingest.sentry.io/1';
  const span = rewrite(envelope({ type: 'span', content_type: words }, { items: [{ name: 'Investigate a handover', ...fields, ...ids, attributes }] }), dsn);
  const tx = rewrite(envelope({ type: 'transaction' }, { transaction: 'Investigate a handover', ...fields, sdk: { name: words, version: words }, contexts: { trace: { ...ids, ...fields, data: attributes } } }), dsn);
  for (const out of [span, tx]) assert.ok(out && !out.toLowerCase().includes(words), out);
  // What the page's own SDK sends, as captured in three browsers, still arrives.
  const typed = (value, type = 'string') => ({ value, type });
  const real = {
    'sentry.origin': typed('manual'), 'sentry.sample_rate': typed(1, 'integer'), 'sentry.segment.id': typed(ids.span_id),
    'sentry.sdk.name': typed('sentry.javascript.browser'), 'sentry.sdk.version': typed('11.29.0'),
    'fault_line.repo': typed('pallets/flask'), 'fault_line.person': typed('Contributor 3'),
  };
  const sent = rewrite(envelope({ type: 'span', content_type: 'application/vnd.sentry.items.span.v2+json' },
    { version: 2, items: [{ name: 'Investigate a handover', ...ids, start_timestamp: 1.5, end_timestamp: 2.5, is_segment: true, status: 'ok', attributes: real }] }), dsn);
  const [kept] = JSON.parse(sent.split('\n')[2]).items;
  assert.deepEqual({ ...kept, attributes: undefined }, { name: 'Investigate a handover', ...ids, start_timestamp: 1.5, end_timestamp: 2.5, is_segment: true, status: 'ok', attributes: undefined });
  for (const [key, value] of Object.entries(real)) assert.deepEqual(kept.attributes[key], value, key);
  // Without real ids there is nothing to forward.
  assert.equal(rewrite(envelope({ type: 'span' }, { items: [{ name: 'Investigate a handover', trace_id: words, span_id: words }] }), dsn), null);
});

// ---- names in file paths ----------------------------------------------------------------------------------------

test('full names and handles leave a path; an ordinary word that is also somebody’s name stays', () => {
  const scrub = makeScrubber([
    { label: 'Contributor 1', names: ['Ada Synthetic'], handles: ['adasynth'], mailboxes: ['ada.s'] },
    { label: 'Contributor 2', names: ['Package', 'facebook', 'qr-smith'], handles: [], mailboxes: ['static', 'qrs99'] },
  ], { keep: ['octo', 'open'] });
  for (const [path, want] of [
    ['people/ada-synthetic/Ada Synthetic notes.py', 'people/Contributor 1/Contributor 1 notes.py'],
    ['src/AdaSynthetic.java', 'src/Contributor 1.java'],
    ['notes/ada_synthetic_todo.md', 'notes/Contributor 1_todo.md'],
    ['users/adasynth_config.js', 'users/Contributor 1_config.js'],
    ['qr-smith/qrs99/ada.s.txt', 'Contributor 2/Contributor 2/Contributor 1.txt'],
    ['package.json', 'package.json'], ['demos/facebook/static/facebook.css', 'demos/facebook/static/facebook.css'],
    ['docs/copyright.md', 'docs/copyright.md'], ['src/adasynthesis.py', 'src/adasynthesis.py'], ['octo/open.js', 'octo/open.js'],
  ]) assert.equal(scrub.path(path), want, path);
});

test('the agent’s tools name a file without the person, take that name back, and cite the real path', async () => {
  const paths = ['ada-synthetic/notes.py', 'Ada Synthetic/notes.py'];
  const evidence = makeEvidence({
    ref: { owner: 'o', repo: 'r' }, head: 'a'.repeat(40),
    result: { files: paths.map(p => ({ p, k: 'code', t: 1, r: 1 })), people: [{ label: 'Contributor 1' }], authors: [[0, 0, 1, 1], [1, 0, 1, 1]], others: [], deps: [[0, 1]], stats: { filesDropped: 0 } },
    walk: { log: [], files: new Map() }, order: [0], objects: new Map(),
    identifier: { everyone: () => [{ names: ['Ada Synthetic'], handles: ['ada-synthetic'], mailboxes: [] }] },
    fetchImpl: async url => new Response(decodeURIComponent(url).endsWith(`/${paths[0]}`) ? '# NOTE: keep the order\n' : 'x = 1\n'),
  });
  const seen = evidence.newSeen();
  const listed = evidence.tools.list_sole_files(seen, 0).files.map(f => f.path);
  assert.equal(new Set(listed).size, 2, 'two files keep two names');
  assert.ok(!JSON.stringify(listed).match(/ada/i), listed);
  const [first, second] = paths.map(evidence.shown);
  assert.equal(evidence.real(first), paths[0]);
  assert.deepEqual(evidence.tools.file_links(seen, 0, { path: first }).imports, [second]);
  const notes = (await evidence.tools.caveats(seen, 0)).comments_that_explain_or_warn;
  assert.equal(notes[0].path, first);
  assert.equal((await evidence.tools.read_file(seen, 0, { path: first })).path, first);
  const checked = await checkBrief({ at_risk: [
    { claim: 'The order matters.', citations: [{ type: 'file', path: first, quote: 'NOTE: keep the order' }] },
    { claim: 'Something else.', citations: [{ type: 'file', path: second, quote: 'not in the file at all' }] },
  ] }, evidence, seen, { leaving: 0 });
  assert.equal(checked.brief.at_risk[0].citations[0].path, paths[0]);
  assert.ok(!JSON.stringify(checked.rejected.map(r => r.reasons)).match(/ada/i), 'the reason goes back to the model');
});

test('a whole run over a path with a name in it: neither model nor Sentry sees the name', { skip: !hasGit() && 'git is not available' }, async () => {
  resetPacing();
  const sent = [];
  startSentry({ SENTRY_DSN: 'https://public@o0.ingest.de.sentry.io/1' }, { transport: () => ({ send: async e => { sent.push(JSON.stringify(e[1])); return { statusCode: 200 }; }, flush: async () => true }), force: true });
  const fx = buildFixture();
  const path = 'team/bo-synthetic/Ada Synthetic notes.js';
  mkdirSync(`${fx.dir}/team/bo-synthetic`, { recursive: true });
  writeFileSync(`${fx.dir}/${path}`, '// NOTE: the order matters here\nexport function start() {\n  return 1;\n}\n');
  fx.git(['add', '-A'], 'cy');
  fx.git(['commit', '-q', '-m', 'add notes'], 'cy'); // Cy has few files, so this one is certainly among those listed
  fx.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fx.dir }).toString().trim();
  fx.pack = fx.git(['pack-objects', '-q', '--stdout', '--revs', '--delta-base-offset', '--filter=blob:none'], 'ada', `${fx.head}\n`);
  const github = await gitHub(fx);
  const asked = []; // every request body the model got
  let turns = 0; let readings = 0;
  const call = (name, args) => Response.json({ id: `i${turns}`, status: 'requires_action', usage: { total_input_tokens: 10, total_output_tokens: 10 }, steps: [{ type: 'function_call', id: `c${turns}`, name, arguments: args }] });
  const fetchImpl = async (url, init) => {
    if (String(url).startsWith('https://raw.githubusercontent.com/')) {
      const file = decodeURIComponent(String(url).split(`/${fx.head}/`)[1]);
      return new Response(execFileSync('git', ['show', `${fx.head}:${file}`], { cwd: fx.dir }));
    }
    if (!String(url).startsWith('https://generativelanguage.')) return github(url, init);
    asked.push(init.body);
    const body = JSON.parse(init.body);
    // The second reader turns down the first claim once, so the model is handed the code under that quote.
    if (body.tools[0].name === 'report') { const first = !readings++; return call('report', { verdicts: [1, 2, 3, 4, 5].map(item => ({ item, verdict: first && item === 1 ? 'not_shown' : 'shown', why: 'ok' })) }); }
    // The model uses the name it was given.
    const given = /"(team\/[^"]*notes\.js)"/.exec(body.input[0].content[0].text)[1];
    const cite = quote => [{ type: 'file', path: given, quote }];
    turns++;
    if (turns === 1) return call('read_file', { path: given });
    return call('submit_brief', {
      summary: 'One file.', questions: [], successor: { contributor: 'none', reason: 'nobody', citations: [] },
      at_risk: [{ claim: 'The order matters.', citations: cite('NOTE: the order matters here') }, { claim: 'It starts.', citations: cite(turns === 2 ? 'quote that is not there' : 'export function start()') }],
      how_it_works: [{ claim: 'It returns one.', citations: cite('return 1;') }, { claim: 'It is one function.', citations: cite('function start() {') }],
    });
  };
  const scanned = await analyzeRepo({ owner: 'o', repo: 'r' }, { fetchImpl: github });
  const at = scanned.files.findIndex(f => f.p === path);
  const leaver = scanned.people[scanned.authors.find(a => a[0] === at)[1]];
  const events = [];
  await traced({}, () => runFor({ cfg: { key: 'not-real', models: ['gemini-3.5-flash-lite'] }, ref: { owner: 'o', repo: 'r' }, personId: leaver.id, fetchImpl, write: m => events.push(m) }));
  await flushSentry(2000);
  const run = events.find(e => e.type === 'result').run;
  assert.ok(run.brief.at_risk.every(c => c.citations.every(x => x.path === path)), 'the reader’s links keep the real path');
  assert.ok(asked.length >= 3 && sent.length > 0);
  const out = `${asked.join('\n')}\n${sent.join('\n')}`;
  assert.match(out, /Under team\/Contributor \d+\/Contributor \d+ notes\.js/);
  for (const [name] of Object.values(PEOPLE).slice(0, 3)) assert.doesNotMatch(out, new RegExp(name.replace(' ', '[ _-]?'), 'i'), name);
});

// ---- the downloaded brief ---------------------------------------------------------------------------------------

test('a backslash or a stray backtick cannot undo the escaping in the downloaded brief', async () => {
  const { markdown } = await import('../../web/src/agent-view.js');
  const summary = String.raw`see \[the notice\](https://evil.example/x) \<img src=https://evil.example/p.png\>`;
  const claim = '``<img src=https://evil.example/q.png>`';
  const run = { repo: 'o/r', head: 'a'.repeat(40), person: 'Contributor 1', soleFiles: 1, files: 2, models: ['m'], traceId: 't', checks: [{}],
    brief: { summary, at_risk: [{ claim, citations: [] }], how_it_works: [], questions: [], successor: null } };
  const md = markdown(run);
  // Each backslash that was there is itself escaped, so the bracket or "<" after it stays escaped too.
  assert.ok(md.includes(String.raw`see \\\[the notice\\\](https://evil.example/x) \\\<img src=https://evil.example/p.png\\\>`), md);
  // A lone backtick is text, and what follows is a real code span.
  assert.ok(md.includes('- \\``<img src=https://evil.example/q.png>`'), md);
});
