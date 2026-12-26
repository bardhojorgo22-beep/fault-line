// What the agent page works out from a run before it draws it, checked on the saved runs it opens with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { rowsFromSpans, rowsFromSteps, readerReasons, itemTexts, verdicts, seconds, pacing, reading } from '../../web/src/trace-rows.js';
import { struck, quotedBy, score, firstDoubt, keySentence, forReader, refused, sentBack } from '../../web/src/story.js';
import { markdown } from '../../web/src/agent-view.js';
import { shortQuestion } from '../../web/src/doubts-view.js';
import { project, inPlainWords } from '../../web/src/projects.js';
import { readRun } from '../../web/src/stream.js';

const saved = name => JSON.parse(readFileSync(new URL(`../../web/public/agent-runs/${name}`, import.meta.url), 'utf8'));
const index = saved('index.json');
const runs = index.map(r => ({ ...r, run: saved(`${r.slug}.json`), spans: saved(`${r.slug}.trace.json`) }));
const bySlug = slug => runs.find(r => r.slug === slug);
const page = readFileSync(new URL('../../web/agent.html', import.meta.url), 'utf8');
const words = html => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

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

test('the first screen quotes the run the page opens with, word for word', () => {
  const figure = page.match(/<figure id="found"[^>]*data-slug="([a-z0-9-]+)">([\s\S]*?)<\/figure>/);
  const { repo, run } = bySlug(figure[1]);
  const doubt = firstDoubt(run);
  assert.equal(words(figure[2].match(/<blockquote>([\s\S]*?)<\/blockquote>/)[1]), keySentence(doubt.quote)[1]);
  assert.equal(words(figure[2].match(/<p class="ag-q">([\s\S]*?)<\/p>/)[1]), shortQuestion(doubt));
  assert.ok(words(figure[2]).includes(` ${project(repo).name}, `), 'it says which project the words are from');
});

test('the first screen asks for no word a stranger would not know, and has one main button', () => {
  const first = page.slice(page.indexOf('<header class="top">'), page.indexOf('<div id="stage"')).replace(/<a class="source wide"[\s\S]*?<\/a>/, '');
  const examples = runs.map(r => Object.values(project(r.repo)).join(': '));
  const seen = [words(first), page.match(/<title>([^<]*)/)[1], ...examples].join(' ');
  assert.doesNotMatch(seen, /\b(claims?|commits?|repositor(y|ies)|repos?|sentry|trac(e|es|ed|ing)|briefs?|git|github|models?|agents?|spans?|tokens?)\b/i);
  assert.equal(first.match(/class="ag-main"/g).length, 1);
  assert.match(first, /<a id="see" class="ag-main" href="#stage">See a real example<\/a>/);
});

test('every project the page offers is described in a few words', () => {
  const small = readFileSync(new URL('../../web/src/agent.js', import.meta.url), 'utf8').match(/tries\.append\(h\('ul', null, \[([^\]]+)\]/)[1].match(/[\w-]+\/[\w-]+/g);
  assert.equal(small.length, 2);
  for (const repo of [...runs.map(r => r.repo), ...small]) assert.ok(project(repo).what?.length > 10 && project(repo).what.length <= 40, repo);
  assert.deepEqual(project('someone/their-thing'), { name: 'their-thing', what: null }); // nothing is made up for the rest
});

test('what a run sends to Google and Sentry is said in full, and its short version leaves out no warning', () => {
  const [, short, full] = page.match(/<details class="ag-privacy">\s*<summary>([^<]*)<\/summary>\s*<p id="live-note"[^>]*>([^<]*)<\/p>/);
  for (const part of [/^Public projects only/, /Google’s Gemini and to Sentry/, /Most names are removed first, but not all/]) assert.match(short, part);
  for (const part of [/^Public repositories only\./, /Google’s Gemini free tier, which Google may use to improve its products, and records them in Sentry/, /Email addresses, and the names found in the history, are removed first/, /owner and name are sent as they are/, /can slip through/, /written on its own, in a file or a commit message, is not removed, so it reaches Google and Sentry\.$/]) assert.match(full, part);
});

test('a claim thrown out of a saved run is shown with what it had quoted', () => {
  const first = runs.find(r => r.backed < r.claims);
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
  const out = struck(run);
  assert.ok(run.rejected.some(r => r.by === 'second reader' && r.text === out.text));
  // With a near twin kept as shown, it is not featured.
  const twin = { ...run, follows: [], brief: { ...run.brief, at_risk: [...run.brief.at_risk, { claim: out.text, support: 'shown', citations: [] }] } };
  assert.notEqual(struck(twin)?.text, out.text);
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
    assert.equal(rest, 'points are backed by the project’s own history');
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
  const { rejected } = bySlug('fastify-fastify').run;
  assert.equal(refused({ rejected: [...rejected, { section: 'questions', text: '', reasons: ['questions: there is no text'] }] }).length, rejected.length);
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
  // On tornado the second item is the first claim about what the code does, not the second claim of the brief.
  const tornado = bySlug('tornadoweb-tornado');
  const first = tornado.spans.find(s => s.op === 'gen_ai.decide' && s.ok);
  assert.equal(itemTexts(first, tornado.spans, tornado.run.brief).get(2), tornado.run.brief.how_it_works[0].claim);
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
  const run = JSON.parse(readFileSync(new URL('../../web/public/agent-runs/pallets-flask.json', import.meta.url), 'utf8'));
  assert.equal(run.tally.thrownOut, 1);
  assert.equal(sentBack(run), 1);
  assert.equal(score(run).back, '1 point was sent back for the AI to correct.');
});

/* What the page says a check did */

test('the score never says the second AI read the questions: it counts the claims that carry its verdict', () => {
  const words = {
    'psf-requests': ['6 of 6', 'A second AI read the 4 claims among them: 3 shown in full by their quotes, 1 in part.'],
    'tornadoweb-tornado': ['7 of 9', 'A second AI read the 5 claims among them: all shown in full by their quotes.'],
  };
  for (const { slug, run } of runs) {
    const claims = [...run.brief.at_risk, ...run.brief.how_it_works].filter(c => c.support);
    const { kept, read } = score(run);
    assert.ok(claims.length < parseInt(kept[0], 10), `${slug}: the questions are among the points`);
    assert.ok(read.includes(`the ${claims.length} claims among them`), `${slug}: ${read}`);
    assert.doesNotMatch(`${kept.join(' ')} ${read}`, /both checks/);
    if (words[slug]) { assert.equal(kept[0], words[slug][0]); assert.equal(read, words[slug][1]); }
  }
  // Read by the writer itself, or not at all: neither is called a second AI.
  const { run } = bySlug('psf-requests');
  const by = sameModel => ({ ...run, checks: run.checks.map(c => ({ ...c, support: { ...c.support, sameModel } })) });
  assert.match(score(by(true)).read, /^The same AI read again the 4 claims/);
  const unread = { ...run, checks: [{ ...run.checks[0], support: null }], brief: { ...run.brief, at_risk: run.brief.at_risk.map(({ support, ...c }) => c), how_it_works: [] } };
  assert.equal(score(unread).read, null);
});

test('the steps are said to be sent to Sentry, never to come from it', () => {
  const web = file => readFileSync(new URL(`../../web/${file}`, import.meta.url), 'utf8');
  for (const file of ['agent.html', 'src/agent.js', 'src/agent-view.js', 'src/trace-view.js']) assert.ok(!/as Sentry (recorded|has)/.test(web(file)), file);
  assert.match(web('src/agent-view.js'), /Every step it took, as sent to Sentry/);
});

test('a wait is put down to what the agent waited for', () => {
  const wait = (id, ms, reason) => ({ id, op: 'fault_line.wait', name: `wait: ${reason}`, at: 0, ms, ok: true, parent: null, attributes: { 'fault_line.wait.reason': reason } });
  const overloaded = 'gemini-3.5-flash-lite: overloaded, trying once more';
  const paced = 'gemini-3.5-flash-lite allows 15 requests a minute on the free tier';
  assert.deepEqual(reading([wait(1, 1500, overloaded)]), ['It waited 1.5 s because a model was overloaded.']);
  assert.deepEqual(reading([wait(1, 3000, paced), wait(2, 1500, overloaded), wait(3, 2000, 'gemini-3.1-flash-lite rate limit')]), ['It waited 5.0 s for the free tier’s limits and 1.5 s because a model was overloaded.']);
  assert.deepEqual(reading([wait(1, 1500, 'gemini-3.5-flash-lite: network, trying once more')]), ['It waited 1.5 s because a model could not be reached.']);
  const title = detail => rowsFromSteps([{ n: 1, at: 1500, ms: 1500, kind: 'wait', label: 'Waited 1.5 s', detail }])[0].title;
  assert.deepEqual([overloaded, paced, 'x: timeout, trying once more'].map(title), ['Waits: the model was overloaded', 'Waits: the free tier’s limit', 'Waits: no answer in time']);
  // On the saved runs: a wait whose step says "overloaded" is nowhere called a limit.
  for (const { slug, run, spans } of runs) {
    const why = run.steps.filter(s => s.kind === 'wait').map(s => s.detail);
    const said = reading(spans).filter(l => l.startsWith('It waited')).join(' ');
    assert.equal(!!said, why.length > 0, slug);
    if (why.length && !why.some(w => /rate limit|requests/.test(w))) assert.doesNotMatch(said, /limits/, slug);
  }
});

/* A live run */

const streamed = (parts, broken) => {
  const left = parts.map(p => new TextEncoder().encode(p));
  return new Response(new ReadableStream({ pull(c) { if (left.length) c.enqueue(left.shift()); else if (broken) c.error(new TypeError('network error')); else c.close(); } }));
};
const line = o => `${JSON.stringify(o)}\n`;

test('a finished run is kept when the connection drops after it has arrived', async () => {
  const seen = [];
  const steps = [line({ type: 'progress', message: 'Reading' }), line({ type: 'step', step: { n: 1 } })];
  const result = line({ type: 'result', run: { person: 'Contributor 1' } });
  assert.deepEqual(await readRun(streamed([...steps, result], true), m => seen.push(m.type)), { person: 'Contributor 1' });
  assert.deepEqual(seen, ['progress', 'step']);
  // Cut inside whatever follows, and a line split over two pieces.
  assert.deepEqual(await readRun(streamed([result, '{"type":"sp'], true)), { person: 'Contributor 1' });
  assert.deepEqual(await readRun(streamed([result.slice(0, 20), result.slice(20)], false)), { person: 'Contributor 1' });
  assert.deepEqual(await readRun(streamed([result.trimEnd()], false)), { person: 'Contributor 1' });
});

test('a run cut off before it finished says so, and the agent\'s own refusal is passed on', async () => {
  const step = line({ type: 'step', step: { n: 1 } });
  await assert.rejects(readRun(streamed([step], true)), e => e.code === 'network' && /broke before the note was finished/.test(e.message));
  await assert.rejects(readRun(streamed([step, '{"type":"resu'], false)), e => e.code === 'server' && /closed before the note arrived/.test(e.message));
  const refusal = line({ type: 'error', code: 'daily_quota', message: 'No quota left.', traceId: 'abc' });
  for (const broken of [true, false]) await assert.rejects(readRun(streamed([step, refusal], broken)), e => e.code === 'daily_quota' && e.message === 'No quota left. (Sentry trace abc)');
});

test('a connection that goes silent is given up, and a note that had arrived is kept', async () => {
  const silent = pieces => ({ body: new ReadableStream({ start(c) { for (const p of pieces) c.enqueue(new TextEncoder().encode(p)); } }) });
  const step = line({ type: 'step', step: { n: 1 } });
  await assert.rejects(readRun(silent([step]), () => {}, 30), e => e.code === 'silent' && /Nothing has arrived for a while/.test(e.message));
  assert.deepEqual(await readRun(silent([step, line({ type: 'result', run: { person: 'Contributor 1' } })]), () => {}, 30), { person: 'Contributor 1' });
});

test('a successor the program named is said to be the program\'s, once, in the download too', () => {
  const { run } = bySlug('tornadoweb-tornado');
  const reason = 'Contributor 5 has changed 40 of the 271 files where Contributor 1 is the main author, most recently active on 2026-12-01.';
  const named = markdown({ ...run, brief: { ...run.brief, successor: { contributor: 'Contributor 5', by: 'program', reason, citations: [{ type: 'authorship', path: 'tornado/web.py', contributor: 'Contributor 5' }], overlap: { files: 40, of: 271 } } } });
  assert.ok(named.includes(`- Contributor 5: ${reason} The program named them, from its own count of who has changed these files: the AI gave no suggestion whose evidence held up.`));
  assert.doesNotMatch(named, /Counted by the program/);
  assert.match(named, /\[tornado\/web\.py\]\(https:/);
  // In the recorded run the program did name them. The AI's own suggestion, as on requests, is followed by the program's count.
  assert.match(markdown(run), /The program named them/);
  const own = markdown(bySlug('psf-requests').run);
  assert.match(own, /Counted by the program: Contributor \d+ has changed \d+ of the \d+ files only Contributor 1 wrote\./);
  assert.doesNotMatch(own, /The program named them/);
});

test('the plain words stand only over the very comment they were written for, in each example that opens with one', () => {
  const with1 = runs.map(({ run }) => firstDoubt(run)).filter(Boolean);
  assert.ok(with1.length >= 3);
  for (const d of with1) assert.ok(inPlainWords(d.quote), d.quote);
  assert.equal(inPlainWords('XXX: unsure about something else'), null);
  assert.equal(inPlainWords(undefined), null);
});
