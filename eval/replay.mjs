// What the checker's finishing steps do to briefs already saved, without running the agent again. DEVELOPMENT set only.
// For each saved run: scan the repository at its commit, rebuild what the run had been shown from its steps, and apply
// today's codeUnder, finishCitations and printedOnce to the saved citations. (The saved brief is not checked a second time: a
// sentence the check had completed has lost its comment marks and would no longer be found.) With --grade N, every claim
// whose citations changed is graded N times both ways, old and new, by the frozen grader, in the same batches.
//
//   node eval/replay.mjs                      list what would change (no model is asked)
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   node eval/replay.mjs --grade 5 --out eval/results/replay/quotes.json
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { analyzeRepo } from '../scan/analyze.js';
import { makeEvidence } from '../api/_lib/agent/evidence.js';
import { finishCitations, printedOnce, SECTIONS } from '../api/_lib/agent/check.js';
import { codeUnder, compact, printed } from '../api/_lib/agent/lines.js';
import { LINE_CHARS } from '../api/_lib/agent/evidence.js';
import { gradeBrief } from './grader.mjs';
import { itemsOf, judgePrompt } from '../api/_lib/agent/support.js';
import { RESULTS, meteredFetch } from './lib.mjs';

const { values: args } = parseArgs({ options: { version: { type: 'string', default: 'v39' }, grade: { type: 'string', default: '0' }, out: { type: 'string' }, batch: { type: 'string', default: '10' } } });
const readings = Number(args.grade);
const dir = `${RESULTS}${args.version}/development`;
const sets = JSON.parse(readFileSync(new URL('./sets.json', import.meta.url), 'utf8'));

const scans = new Map(); // repo -> { evidence, person }
async function evidenceFor(job) {
  if (!scans.has(job.repo)) {
    const [owner, repo] = job.repo.split('/');
    let seenByScan = null;
    const result = await analyzeRepo({ owner, repo }, { at: job.commit, maxBytes: 60e6, inspect: x => { seenByScan = x; } });
    scans.set(job.repo, { evidence: makeEvidence({ ref: { owner, repo }, result, ...seenByScan }), person: result.people.findIndex(p => p.id === job.person) });
  }
  return scans.get(job.repo);
}

/** What the run had been shown: the tools it used, asked again. Lines read are taken from the step's own words. */
async function shownTo(evidence, person, run) {
  const seen = evidence.newSeen();
  for (const s of run.steps.filter(x => x.kind === 'tool' && x.status === 'ok')) {
    const [name, ...rest] = s.label.split(' ');
    const path = rest.join(' ');
    if (name === 'read_file') {
      const [, from, to] = /^lines (\d+)-(\d+) of/.exec(s.detail);
      const p = evidence.real(path);
      await evidence.text(p);
      if (!seen.files.has(p)) seen.files.set(p, new Set());
      for (let n = Number(from); n <= Number(to); n++) seen.files.get(p).add(n);
    } else if (evidence.tools[name]) await evidence.tools[name](seen, person, path ? { path } : {});
  }
  return seen;
}

/** A saved citation as the check holds one before it is finished: where it lies and how it could grow. */
async function placed(evidence, seen, c) {
  if (c.type !== 'file') return { citation: c };
  const lines = (await evidence.text(c.path)).split('\n');
  const shown = seen.files.get(c.path);
  for (let k = c.line; k < c.line + 12 && shown.has(k); k++) {
    if (!compact(lines.slice(c.line - 1, k).map(l => l.slice(0, LINE_CHARS)).join(' ')).includes(compact(c.quote))) continue;
    const grow = completeSentence(lines, shown, c.line, k, c.path) ? null : stop => codeUnder(lines, shown, c.line, k, c.path, stop);
    return { citation: c, from: c.line, to: k, grow };
  }
  return { citation: c, from: c.line, to: c.line }; // a completed sentence: nothing more is added to it
}

/** The saved brief with its citations finished, one quote to a place, and repeats left out. */
async function replayed(evidence, seen, brief) {
  const out = { ...brief };
  for (const s of SECTIONS) {
    out[s] = [];
    for (const item of brief[s] || []) {
      const found = [];
      for (const c of item.citations) found.push(await placed(evidence, seen, c));
      out[s].push({ ...item, citations: finishCitations(found) });
    }
  }
  return printedOnce(out);
}

const claims = brief => ['at_risk', 'how_it_works'].flatMap(s => (brief[s] || []).map((x, i) => ({ ...x, at: `${s}.${i}` })));
const quoted = c => JSON.stringify(c.citations.map(z => [z.type, z.path, z.line, z.quote ?? z.sha]));

const changed = [];
const totals = { runs: 0, claims: 0, changed: 0, fileCitations: 0, longer: 0, addedChars: 0, droppedInClaims: 0, droppedInItems: 0, readerChars: [0, 0], readerCharsMax: [0, 0] };
for (const file of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const record = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
  if (!record.run) continue;
  const job = sets.development.find(x => x.repo === record.repo);
  const { evidence, person } = await evidenceFor(job);
  const seen = await shownTo(evidence, person, record.run);
  // A line quoted in the saved brief had been shown, whatever way it got there (the code handed back with a refusal is
  // not among the steps).
  for (const c of SECTIONS.flatMap(x => record.run.brief[x] || []).flatMap(x => x.citations).filter(c => c.type === 'file')) {
    if (!seen.files.has(c.path)) seen.files.set(c.path, new Set());
    seen.files.get(c.path).add(c.line);
  }
  const brief = await replayed(evidence, seen, record.run.brief);
  totals.runs++;
  // What the second reader is sent for these claims: its input grows with the quotes.
  for (const [i, b] of [record.run.brief, brief].entries()) {
    const chars = judgePrompt(itemsOf(b).filter(x => x.section !== 'questions')).length;
    totals.readerChars[i] += chars;
    totals.readerCharsMax[i] = Math.max(totals.readerCharsMax[i], chars);
  }
  const count = b => SECTIONS.flatMap(x => b[x] || []).reduce((n, x) => n + x.citations.length, 0);
  totals.droppedInItems += count(record.run.brief) - count(brief);
  const after = claims(brief);
  for (const [i, old] of claims(record.run.brief).entries()) {
    const now = after[i];
    totals.claims++;
    totals.droppedInClaims += old.citations.length - now.citations.length;
    totals.fileCitations += now.citations.filter(z => z.type === 'file').length;
    for (const z of now.citations.filter(x => x.type === 'file')) {
      const was = old.citations.find(o => o.type === 'file' && o.path === z.path && o.line === z.line);
      if (was && z.quote.length > was.quote.length) { totals.longer++; totals.addedChars += z.quote.length - was.quote.length; }
    }
    if (quoted(old) === quoted(now)) continue;
    totals.changed++;
    const grade = record.grade?.items.find(x => x.text === old.claim)?.verdict ?? null;
    changed.push({ id: `${file.replace('.json', '')}:${old.at}`, claim: old.claim, saved: grade, before: old.citations, after: now.citations });
  }
}
console.log(JSON.stringify(totals));
if (!readings) {
  for (const x of changed) {
    console.log(`\n${x.id} (saved: ${x.saved}) ${x.claim}`);
    for (const [name, list] of [['old', x.before], ['new', x.after]]) for (const c of list) console.log(`  ${name} ${c.type === 'file' ? `${c.path}:${c.line} ${c.quote}` : c.type === 'commit' ? `commit ${c.sha}` : c.path}`);
  }
  process.exit(0);
}

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('GEMINI_API_KEY is not set.'); process.exit(1); }
const size = Number(args.batch);
const batches = Array.from({ length: Math.ceil(changed.length / size) }, (_, i) => changed.slice(i * size, (i + 1) * size));
let stopped = null;
for (const x of changed) x.verdicts = { before: [], after: [] };
// Each answer is saved as it arrives, so that a stopped run costs no request twice.
const state = args.out ? `${args.out}.state.json` : null;
const id = x => `${x.id} ${x.claim}`;
const saved = state && existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : {};
for (const x of changed) if (saved[id(x)]) x.verdicts = saved[id(x)];
const save = () => {
  if (!state) return;
  mkdirSync(dirname(state), { recursive: true });
  writeFileSync(state, JSON.stringify(Object.fromEntries(changed.map(x => [id(x), x.verdicts]))));
};
for (let r = 0; r < readings && !stopped; r++) {
  for (const [b, batch] of batches.entries()) {
    for (const side of r % 2 ? ['after', 'before'] : ['before', 'after']) { // neither side is always asked first
      if (stopped) break;
      if (batch.every(x => x.verdicts[side][r])) continue;
      const fetchImpl = meteredFetch({ run: `replay:${side}:${r + 1}.${b + 1}`, perMinute: 6, onStop: why => { stopped = why; } });
      const grade = await gradeBrief({ at_risk: batch.map(x => ({ claim: x.claim, citations: x[side] })) }, { key, fetchImpl, attempts: 2, waitMs: 30_000 });
      if (grade.failed) { console.log(`reading ${r + 1}, batch ${b + 1}, ${side}: ${grade.failed}`); if (grade.failed === 'daily_quota') stopped = grade.failed; }
      batch.forEach((x, i) => { x.verdicts[side][r] = grade.items[i]?.verdict ?? null; });
      save();
    }
  }
  console.log(`reading ${r + 1} done`);
}

// Only claims graded on both sides of a reading count in it.
const per = Array.from({ length: readings }, (_, r) => {
  const both = changed.filter(x => x.verdicts.before[r] && x.verdicts.after[r]);
  const shown = side => both.filter(x => x.verdicts[side][r] === 'shown').length;
  const none = side => both.filter(x => x.verdicts[side][r] === 'not_shown').length;
  return { claims: both.length, shownBefore: shown('before'), shownAfter: shown('after'), notShownBefore: none('before'), notShownAfter: none('after') };
}).filter(x => x.claims);
console.table(per);
const sum = k => per.reduce((n, x) => n + x[k], 0);
const summary = { ...totals, readings: per.length, gradedClaims: sum('claims'), shownBefore: sum('shownBefore'), shownAfter: sum('shownAfter'), notShownBefore: sum('notShownBefore'), notShownAfter: sum('notShownAfter') };
console.log(JSON.stringify(summary), stopped ? `Stopped: ${stopped}.` : '');
if (args.out) {
  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, `${JSON.stringify({ version: args.version, writtenAt: new Date().toISOString(), stopped, summary, readings: per, claims: changed }, null, 1)}\n`);
}
process.exit(stopped ? 2 : 0);
