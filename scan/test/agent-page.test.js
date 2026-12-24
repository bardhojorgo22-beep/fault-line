// What the agent page works out from a run before it draws it, checked on the saved runs it opens with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { rowsFromSpans, rowsFromSteps, readerReasons, itemTexts, verdicts, seconds, pacing } from '../../web/src/trace-rows.js';
import { struck, quotedBy, score, firstDoubt, keySentence, forReader, refused, sentBack } from '../../web/src/story.js';
import { markdown } from '../../web/src/agent-view.js';

const saved = name => JSON.parse(readFileSync(new URL(`../../web/public/agent-runs/${name}`, import.meta.url), 'utf8'));
const index = saved('index.json');
const runs = index.map(r => ({ ...r, run: saved(`${r.slug}.json`), spans: saved(`${r.slug}.trace.json`) }));
const bySlug = slug => runs.find(r => r.slug === slug);

test('every saved run draws as a waterfall with both checks and no step of no length', () => {
  for (const { slug, run, spans } of runs) {
    const rows = rowsFromSpans(spans, run.steps);
    assert.ok(rows.length >= 8, `${slug}: ${rows.length} rows`);
    for (const kind of ['model', 'tool', 'check', 'judge']) assert.ok(rows.some(r => r.kind === kind), `${slug}: no ${kind} row`);
    assert.equal(new Set(rows.map(r => r.key)).size, rows.length, `${slug}: keys repeat`);
    assert.ok(rows.every(r => r.title && r.at >= 0 && r.ms >= 0), `${slug}: a row without a title or a place`);
    assert.ok(rows.every(r => r.kind === 'switch' || seconds(r.ms) !== '0 ms'), `${slug}: a step reads as 0 ms`);
    for (const turn of run.follows || []) assert.ok(rowsFromSteps(turn.steps).length >= 3, `${slug}: follow-up ${turn.follow}`);
  }
});

test('a span still running draws before it has any attributes', () => {
  const rows = rowsFromSpans([{ id: 'a', parent: null, name: 'chat gemini-x', op: 'gen_ai.chat', at: 0, ms: 5, ok: true, open: true, attributes: {} }], []);
  assert.deepEqual(rows.map(r => [r.kind, r.open, r.title]), [['model', true, 'Model is thinking']]);
});

test('the run the page opens with had a claim thrown out, and shows what that claim had quoted', () => {
  const first = runs.find(r => r.backed < r.claims);
  assert.equal(first.slug, runs[0].slug, 'the first chip is the run that opens');
  const out = struck(first.run);
  assert.ok(out, `${first.slug}: nothing to show`);
  assert.ok(out.quoted, `${first.slug}: the quote is not recorded`);
  // Nothing on screen is made up: the words are in the run's own record of the refusal.
  const record = first.run.rejected.find(r => r.text === out.text);
  assert.ok(JSON.stringify(record).includes(JSON.stringify(out.quoted.quote).slice(1, -1)), out.quoted.quote);
});

test('the quote beside a thrown-out claim comes from its citations or from the check\'s reason, else nothing', () => {
  const missing = { reasons: ['the quoted text is not in the lines read from a/b.py: "def prepare("'] };
  assert.deepEqual(quotedBy(missing), { quote: 'def prepare(', path: 'a/b.py', line: null, missing: true });
  const cited = { citations: [{ type: 'commit', sha: 'abc1234' }, { type: 'file', path: 'c.js', line: 7, quote: 'function f() {' }], reasons: ['a second reader says so'] };
  assert.deepEqual(quotedBy(cited), { quote: 'function f() {', path: 'c.js', line: 7, missing: false });
  assert.equal(quotedBy({ reasons: ['it cites nothing'] }), null);
  assert.equal(quotedBy(null), null);
});

test('a doubt is quoted from the code, and no struck claim that the brief also keeps is featured', () => {
  const { run } = bySlug('tornadoweb-tornado');
  const doubt = firstDoubt(run);
  assert.equal(keySentence(doubt.quote)[1], 'I don\'t really understand why.');
  assert.equal(keySentence(doubt.quote).join(''), doubt.quote);
  // Both claims this recording's follow-up struck have a near twin kept as shown, so neither is featured.
  assert.ok(run.follows.some(f => f.rejected.some(r => r.by === 'second reader' && r.text)));
  assert.equal(struck(run), null);
});

test('a struck claim is featured when the brief keeps nothing like it', () => {
  const reason = 'at_risk: a second reader says the quoted text does not show this (it is only a def line). Quote the line that does.';
  const run = kept => ({ brief: { at_risk: kept, how_it_works: [] }, rejected: [{ by: 'second reader', text: 'The loop closes every socket on exit', reasons: [reason] }] });
  assert.equal(struck(run([])).by, 'reader');
  assert.equal(struck(run([{ support: 'partly', claim: 'The loop closes every socket on exit' }])).by, 'reader');
  assert.equal(struck(run([{ support: 'shown', claim: 'The loop closes every socket on exit' }])), null);
});

test('what was struck out, and why, is the run\'s own', () => {
  for (const { slug, run } of runs) {
    const out = struck(run);
    const all = [run, ...(run.follows || [])].flatMap(t => t.rejected.map(r => r.text));
    if (!all.length) assert.equal(out, null, slug);
    else if (out) {
      assert.ok(all.includes(out.text), `${slug}: ${out.text}`);
      assert.ok(out.why && !/^(at_risk|how_it_works|questions):/.test(out.why), `${slug}: ${out.why}`);
    }
    const [kept, rest] = score(run).kept;
    assert.match(kept, /^\d+ of \d+$/);
    assert.match(rest, /in the brief/);
  }
  assert.equal(forReader('at_risk: a second reader found that the quotes do not show this: It is only a def line.'), forReader(forReader('at_risk: a second reader found that the quotes do not show this: It is only a def line.')));
});

test('a reason is put under a "partly" claim only when it is that claim\'s', () => {
  let found = 0;
  for (const { slug, run, spans } of runs) {
    const partly = new Set([...run.brief.at_risk, ...run.brief.how_it_works].filter(c => c.support === 'partly').map(c => c.claim));
    for (const [claim, reason] of readerReasons(spans, run.brief)) {
      assert.ok(partly.has(claim), `${slug}: ${claim}`);
      assert.ok(reason.length > 10);
      found++;
    }
  }
  assert.ok(found >= 3, `only ${found} reasons recovered`);
  assert.equal(readerReasons(null, runs[0].run.brief).size, 0);
});

test('an entry the model filed with no sentence is not counted as a claim thrown out', () => {
  const careful = bySlug('tornadoweb-tornado').run.follows.find(f => f.follow === 'careful');
  assert.equal(careful.rejected.length, 3);
  assert.equal(refused(careful).length, 2);
  const blank = 'claim: there is no text: put one sentence in the "claim" field';
  const run = { rejected: [{ text: '', reasons: [blank] }], tally: { kept: 3, thrownOut: 1, shown: 3, partly: 0 }, checks: [{ claims: 4, accepted: 3, rejected: 1, reasons: [blank] }, { claims: 0, accepted: 0, rejected: 0, support: { notShown: 0 } }] };
  assert.equal(score(run).kept[0], '3 of 3');
  assert.equal(sentBack(run), 0);
});

test('every verdict the second reader row shows has the claim it is about', () => {
  for (const { slug, run, spans } of runs) {
    for (const d of spans.filter(s => s.op === 'gen_ai.decide' && s.ok)) {
      const texts = itemTexts(d, spans, run.brief);
      for (const k of verdicts(d).keys()) assert.ok(texts.get(k)?.length > 10, `${slug}: claim ${k} has no words`);
    }
  }
  // On tornado the third item is the first claim about what the code does, not the third claim of the brief.
  const tornado = bySlug('tornadoweb-tornado');
  const first = tornado.spans.find(s => s.op === 'gen_ai.decide' && s.ok);
  assert.equal(itemTexts(first, tornado.spans, tornado.run.brief).get(3), tornado.run.brief.how_it_works[0].claim);
});

test('the download prints each place a claim cites once', () => {
  for (const { slug, run } of runs) {
    let lines = [];
    for (const line of [...markdown(run).split('\n'), '']) {
      if (/^\s*[-*] \[`?/.test(line) && line.includes('](https://')) { lines.push(line.trim()); continue; }
      assert.equal(new Set(lines).size, lines.length, `${slug}: ${lines.join(' / ')}`);
      lines = [];
    }
  }
});

test('a replay gives each step the same time, however long the step took', () => {
  for (const { slug, run, spans } of runs) {
    const rows = rowsFromSpans(spans, run.steps);
    const total = Math.max(...rows.map(r => r.at + r.ms));
    const pace = pacing(rows, total);
    const starts = [...new Set(rows.map(r => r.at))].sort((a, b) => a - b);
    assert.ok(pace.ms >= 3000 && pace.ms <= 8000, `${slug}: ${pace.ms} ms`);
    // Each start is reached after an equal share of the time, so the longest call holds the screen no longer than others.
    starts.forEach((at, i) => assert.ok(Math.abs(pace.at(i / starts.length) - at) < 1e-6, `${slug}: step ${i}`));
    assert.equal(pace.at(1), total);
    assert.equal(pace.at(7), total);
    let last = -1;
    for (let i = 0; i <= 200; i++) { const t = pace.at(i / 200); assert.ok(t >= last, `${slug}: time ran back`); last = t; }
  }
  assert.equal(pacing([], 100).at(1), 100);
  assert.equal(pacing([{ at: 5 }], 5).at(0.5), 5);
});

test('every Sentry screenshot is small, lazy, described, and says which run it is not', () => {
  const file = path => new URL(`../../web/${path}`, import.meta.url);
  const sources = readFileSync(file('agent.html'), 'utf8') + readFileSync(file('src/agent-view.js'), 'utf8');
  const shown = [...new Set([...sources.matchAll(/\/sentry\/[\w-]+\.webp/g)].map(m => m[0]))];
  assert.equal(shown.length, 3);
  for (const src of shown) assert.ok(statSync(file(`public${src}`)).size < 80_000, `${src} is too big`);
  const html = readFileSync(file('agent.html'), 'utf8');
  const images = [...html.matchAll(/<img [^>]*src="\/sentry\/[^>]*>/g)].map(m => m[0]);
  assert.equal(images.length, 2);
  for (const img of images) assert.ok(/loading="lazy"/.test(img) && /alt="[^"]{40,}"/.test(img) && /width="\d+" height="\d+"/.test(img), img);
  assert.match(sources, /Not the run above/);
  assert.match(html, /nothing was billed/);
});

test('a claim sent back and never put right is not reported as fixed', async () => {
  const { score, sentBack } = await import('../../web/src/story.js');
  const run = JSON.parse(readFileSync(new URL('../../web/public/agent-runs/psf-requests.json', import.meta.url), 'utf8'));
  assert.equal(run.tally.thrownOut, 1);
  assert.equal(sentBack(run), 1);
  assert.match(score(run).detail, /1 claim was sent back for the agent to correct\./);
  assert.doesNotMatch(score(run).detail, /filed again/);
});
