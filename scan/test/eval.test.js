// The evaluation harness (eval/): the sets stay well formed, the grader stays frozen, the caps hold. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { graderHash, gradeBrief, GRADER_MODEL } from '../../eval/grader.mjs';
import { meteredFetch, readLedger, sent, stats, median, metricsOf, quotaDay, GEMINI_HOST, WRITER_MODEL } from '../../eval/lib.mjs';
import { group } from '../../eval/summary.mjs';
import { coverage, totals, table } from '../../eval/first-week.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

test('eval sets: 8 development and 6 held-out repositories, none in both, each pinned', () => {
  const sets = JSON.parse(read('../../eval/sets.json'));
  assert.equal(sets.development.length, 8);
  assert.equal(sets.heldOut.length, 6);
  const all = [...sets.development, ...sets.heldOut];
  assert.equal(new Set(all.map(x => x.repo.toLowerCase())).size, all.length);
  for (const x of all) { assert.match(x.commit, /^[0-9a-f]{40}$/); assert.match(x.person, /^c\d+$/); }
  assert.match(sets.heldOutRule, /NOBODY MAY TUNE/);
  // A held-out repository must not be one of the page's saved runs or the old fixed set.
  const saved = JSON.parse(read('../../web/public/agent-runs/index.json')).map(e => e.repo.toLowerCase());
  for (const x of sets.heldOut) assert.ok(!saved.includes(x.repo.toLowerCase()), x.repo);
});

test('the grader imports nothing from the agent and has not changed', () => {
  assert.doesNotMatch(read('../../eval/grader.mjs'), /from '\.\.\//);
  assert.equal(graderHash(), 'f9e5b6128f895233');
});

const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const call = (f, tools, model = WRITER_MODEL) => f(`${GEMINI_HOST}v1beta/interactions`, { method: 'POST', body: JSON.stringify({ model, tools: tools.map(name => ({ name })) }) });
const scratch = () => mkdtempSync(join(tmpdir(), 'fl-eval-'));

test('metered fetch: the writer cap stops the run, other requests and other hosts pass', async () => {
  const dir = scratch();
  const ledger = join(dir, 'ledger.jsonl');
  const stops = [];
  const f = meteredFetch({ ledger, budget: 2, onStop: r => stops.push(r), fetchImpl: async () => reply({ steps: [] }) });
  await call(f, ['submit_brief']);
  await call(f, ['submit_brief'], 'gemini-3.1-flash-lite'); // the writer on a fallback model counts too
  await assert.rejects(call(f, ['submit_brief']), /request cap/);
  await call(f, ['report'], 'gemini-3.1-flash-lite'); // the second reader is not the writer
  await f('https://raw.githubusercontent.com/a/b/c', {});
  assert.deepEqual(stops, ['request cap']);
  assert.equal(sent(readLedger(ledger)).length, 3);
  assert.equal(f.stats.writerRequests, 2);
  rmSync(dir, { recursive: true });
});

test('metered fetch: the daily quota of the writer’s model ends the run, and is written down', async () => {
  const dir = scratch();
  const ledger = join(dir, 'ledger.jsonl');
  const stops = [];
  const f = meteredFetch({ ledger, onStop: r => stops.push(r), fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'quota_exceeded', message: 'daily' } }), { status: 429 }) });
  await assert.rejects(call(f, ['submit_brief']), /daily quota/);
  assert.deepEqual(stops, [`daily quota of ${WRITER_MODEL}`]);
  assert.equal(readLedger(ledger).filter(e => e.fail === 'daily_quota').length, 1);
  assert.equal(sent(readLedger(ledger)).length, 1);
  rmSync(dir, { recursive: true });
});

test('grading: verdicts are read item by item, and a refusal leaves them empty', async () => {
  const brief = { at_risk: [{ claim: 'a', citations: [] }], how_it_works: [{ claim: 'b', citations: [] }], questions: [] };
  const good = await gradeBrief(brief, { key: 'k', fetchImpl: async () => reply({ steps: [{ type: 'function_call', name: 'report', arguments: { verdicts: [{ item: 2, verdict: 'shown', why: 'x' }, { item: 1, verdict: 'nonsense' }] } }] }) });
  assert.equal(good.model, GRADER_MODEL);
  assert.deepEqual(good.items.map(i => i.verdict), [null, 'shown']);
  const bad = await gradeBrief(brief, { key: 'k', attempts: 1, fetchImpl: async () => new Response('{}', { status: 503 }) });
  assert.equal(bad.failed, 'http_503');
  assert.deepEqual(bad.items.map(i => i.verdict), [null, null]);
});

test('arithmetic: mean, median and range leave out what is missing', () => {
  assert.equal(median([5, 1, 9, 3]), 4);
  assert.deepEqual(stats([4, null, 2, undefined, 6]), { n: 3, mean: 4, median: 4, min: 2, max: 6, total: 12 });
  assert.deepEqual(stats([null]), { n: 0 });
  assert.equal(quotaDay(Date.parse('2026-12-23T07:59:00Z')), '2026-12-22'); // 08:59 in Tirana: still yesterday's quota
  assert.equal(quotaDay(Date.parse('2026-12-23T08:01:00Z')), '2026-12-23');
});

test('a run becomes numbers; a failed or ungraded run adds nothing to the averages', () => {
  const run = { tally: { kept: 3, thrownOut: 1, shown: 1, partly: 1 }, checks: [{ claims: 4, rejected: 1, support: { notShown: 1 } }], brief: { successor: { contributor: 'Contributor 2' } }, usage: { input: 100, output: 10, calls: 3 }, toolCalls: 4, ms: 2000, waitMs: 500, models: ['m'], traceId: 't' };
  const grade = { items: [{ section: 'at_risk', verdict: 'shown' }, { section: 'how_it_works', verdict: 'partly' }, { section: 'questions', verdict: 'shown' }] };
  const m = metricsOf({ run, grade, totalMs: 3000 });
  assert.equal(m.shareFullyShown, 50);
  assert.equal(m.gradedClaims, 2);
  assert.equal(m.unsupportedFirst, 2);
  assert.equal(m.successorNamed, 1);
  const record = x => ({ metrics: { totalSeconds: 3 }, ...x });
  const g = group([record({ run: { ...run, steps: [] }, grade }), record({ failed: { code: 'quota' } }), record({ run: { ...run, steps: [] }, grade: { failed: 'http_503', items: [] } })]);
  assert.equal(g.finished, 2);
  assert.equal(g.failed, 1);
  assert.equal(g.graded, 1);
  assert.equal(g.shareFullyShown.n, 1);
  assert.equal(g.inputTokens.n, 2);
  assert.equal(g.pooledShareFullyShown, 50);
});

test('first week: the files the page says to read, and how many the brief cites, over the runs both sides have', () => {
  const cite = path => ({ citations: [{ type: 'file', path }] });
  const holdings = { files: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((path, i) => ({ path, rank: i + 1 })) };
  // A claim and a question count; a file below the first six, and a commit, do not.
  const brief = { at_risk: [cite('a')], how_it_works: [cite('g'), { citations: [{ type: 'commit', sha: 'abc1234', path: 'c' }] }], questions: [cite('b')] };
  const run = { holdings, brief, usage: { input: 100, output: 1 }, tally: { kept: 2, thrownOut: 0, shown: 1, partly: 1 }, checks: [], ms: 2000, waitMs: 0 };
  assert.deepEqual(coverage(run), { read: 6, cited: 2 });
  assert.equal(coverage({ ...run, holdings: undefined }), null);
  const graded = { items: [{ section: 'at_risk', verdict: 'shown' }, { section: 'how_it_works', verdict: 'partly' }] };
  const record = (repo, extra) => ({ repo, run, requests: { requests: 5 }, ...extra });
  const sum = totals([record('o/x', { grade: graded }), record('o/x', {}), record('o/x', { run: null })]);
  assert.deepEqual([sum.runs, sum.failed, sum.cited, sum.read, sum.shown, sum.claims, sum.inputTokens, sum.agentSeconds, sum.requests], [2, 1, 4, 12, 1, 2, 100, 2, 10]);
  assert.equal(totals([record('o/x', {})]).shown, null); // not graded is not 0
  const text = table([{ label: 'old', records: [record('o/x', {}), record('o/only-old', {})] }, { label: 'new', records: [record('o/x', {})] }]);
  assert.match(text, /^1 repositories: o\/x$/m);
  assert.match(text, /\| First-week "Read" files the brief cites \| 2 of 6 \(33%\) \| 2 of 6 \(33%\) \|/);
  assert.doesNotMatch(text, /only-old/);
});
