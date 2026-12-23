// What the agent page works out from a run before it draws it, checked on the saved runs it opens with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowsFromSpans, rowsFromSteps, readerReasons, itemTexts, verdicts, seconds } from '../../web/src/trace-rows.js';
import { struck, score, firstDoubt, keySentence, forReader, refused, sentBack } from '../../web/src/story.js';
import { markdown } from '../../web/src/agent-view.js';

const saved = name => JSON.parse(readFileSync(new URL(`../../web/public/agent-runs/${name}`, import.meta.url), 'utf8'));
const index = saved('index.json');
const runs = index.map(r => ({ ...r, run: saved(`${r.slug}.json`), spans: saved(`${r.slug}.trace.json`) }));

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

test('the first run on the page shows a doubt from the code, and no struck claim that the brief also keeps', () => {
  const { run } = runs[0];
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
  const careful = runs[0].run.follows.find(f => f.follow === 'careful');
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
  const [tornado] = runs;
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
