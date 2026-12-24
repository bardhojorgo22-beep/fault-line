// Runs a version of the citation check over briefs that real runs filed, as their traces in Sentry hold them. No model.
//
// The filings are the `gen_ai.tool.call.arguments` of `execute_tool submit_brief` spans: every one, from 54 runs, in which
// a check refused something or the model used a field name the program does not know (55 of 94 filings). Development,
// `fresh` and saved runs only: nothing from the held-out sets. For each, the repository is scanned at the run's commit and
// what the agent had been shown by then is rebuilt from the run's own steps.
//
//   node eval/replay-filings.mjs                       this checkout's check
//   node eval/replay-filings.mjs --check ../live40     the check of another checkout, on the same evidence
//   node eval/replay-filings.mjs --out file.json       every verdict, for comparing two checks claim by claim
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { analyzeRepo } from '../scan/analyze.js';
import { makeEvidence } from '../api/_lib/agent/evidence.js';
import { RESULTS } from './lib.mjs';

const { values: args } = parseArgs({ options: { check: { type: 'string', default: '.' }, evidence: { type: 'string' }, out: { type: 'string' }, runs: { type: 'string', default: `${RESULTS}` }, saved: { type: 'string', default: '' }, list: { type: 'boolean', default: false } } });
const { checkBrief } = await import(pathToFileURL(resolve(args.check, 'api/_lib/agent/check.js')));
const make = args.evidence ? (await import(pathToFileURL(resolve(args.evidence, 'api/_lib/agent/evidence.js')))).makeEvidence : makeEvidence;
const filings = readFileSync(`${RESULTS}traces/filings-24dec.jsonl`, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

// The finished runs, by the start of their trace id.
const runs = new Map();
const take = (file, set) => { const d = JSON.parse(readFileSync(file, 'utf8')); const run = d.run ?? d; if (run?.traceId) runs.set(run.traceId.slice(0, 8), { ...run, set, commit: d.commit ?? run.head }); };
for (const v of ['v39', 'v40', 'v41', 'v42']) for (const set of ['development', 'fresh']) {
  const dir = `${args.runs}${v}/${set}`;
  if (existsSync(dir)) for (const f of readdirSync(dir).filter(x => /\.\d+\.json$/.test(x))) take(`${dir}/${f}`, set);
}
if (args.saved) for (const f of readdirSync(args.saved).filter(x => x.endsWith('.json') && !/trace|index/.test(x))) take(`${args.saved}/${f}`, 'saved');

/** GitHub drops a connection now and then: a replay that asks it for many repositories tries again. */
async function patiently(work) {
  for (let n = 1; ; n++) {
    try { return await work(); } catch (e) { if (n === 4 || e.code !== 'network') throw e; await new Promise(r => setTimeout(r, n * 4000)); }
  }
}

const scans = new Map();
async function evidenceFor(repo, commit) {
  const key = `${repo}@${commit}`;
  if (!scans.has(key)) {
    const [owner, name] = repo.split('/');
    let inside = null;
    const result = await patiently(() => analyzeRepo({ owner, repo: name }, { at: commit, maxBytes: 60e6, inspect: x => { inside = x; } }));
    scans.set(key, make({ ref: { owner, repo: name }, result, ...inside }));
  }
  return scans.get(key);
}

/** A path as an older version named it, with a person's name taken out, turned back into the file it was. */
function known(evidence, path) {
  if (typeof path !== 'string' || evidence.has(evidence.real(path)) || !/\[person\]|Contributor \d+/.test(path)) return path;
  const like = new RegExp(`^${path.split(/\[person\]|Contributor \d+/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')}$`);
  const found = evidence.result.files.filter(f => like.test(f.p));
  return found.length === 1 ? evidence.shown(found[0].p) : path;
}
/** The same for a quote: a word of the code that an older version took for a person's name. */
async function knownWords(evidence, path, quote) {
  if (typeof quote !== 'string' || !/\[person\]|Contributor \d+/.test(quote) || !evidence.has(evidence.real(path))) return quote;
  const text = await evidence.text(evidence.real(path));
  if (text.replace(/\s+/g, ' ').includes(quote.replace(/\s+/g, ' ').trim())) return quote;
  const like = new RegExp(quote.trim().split(/\[person\]|Contributor \d+/).map(s => s.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')).join('[\\w.]+'));
  return like.exec(text)?.[0] ?? quote;
}
async function asNow(evidence, v) {
  if (Array.isArray(v)) return Promise.all(v.map(x => asNow(evidence, x)));
  if (!v || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = k === 'path' ? known(evidence, x) : await asNow(evidence, x);
  if (out.path && out.quote) out.quote = await knownWords(evidence, out.path, out.quote);
  return out;
}

/** What the run had been shown when it filed for the nth time. */
async function shownBefore(evidence, person, run, nth, earlier) {
  const seen = evidence.newSeen();
  let checks = 0;
  for (const s of run.steps) {
    if (s.kind === 'check' && s.label.startsWith('Checked') && ++checks === nth) break;
    if (s.kind !== 'tool' || s.status !== 'ok') continue;
    const [name, ...rest] = s.label.split(' ');
    const path = known(evidence, rest.join(' '));
    if (name === 'read_file') {
      const [, from, to] = /^lines (\d+)-(\d+) of/.exec(s.detail);
      const p = evidence.real(path);
      await evidence.text(p);
      if (!seen.files.has(p)) seen.files.set(p, new Set());
      for (let n = Number(from); n <= Number(to); n++) seen.files.get(p).add(n);
    } else if (evidence.tools[name]) await evidence.tools[name](seen, person, path ? { path } : {});
  }
  // After a refusal the code under a weak quote is handed back, which the steps do not record: every quoted line of the
  // first filing gets it here, for each version of the check alike.
  for (const c of earlier) await evidence.under(seen, c.path, c.line).catch(() => {});
  return seen;
}

/** Until version 44 one of our tools cut every line it showed at 160 characters. Is this quote made of lines cut that way? */
const flat = s => String(s ?? '').replace(/\\([ntr"])/g, (_, c) => (c === '"' ? '"' : ' ')).replace(/\s+/g, ' ').trim();
async function cutShort(evidence, c) {
  const path = evidence.real(c?.path);
  if (!c?.quote || !evidence.has(path)) return false;
  const lines = (await evidence.text(path)).split('\n').map(l => l.trim());
  return !flat(lines.join(' ')).includes(flat(c.quote)) && flat(lines.map(l => l.slice(0, 160)).join(' ')).includes(flat(c.quote));
}
const citedIn = v => (Array.isArray(v) ? v.flatMap(citedIn) : v && typeof v === 'object' ? [...(typeof v.quote === 'string' ? [v] : []), ...Object.values(v).flatMap(citedIn)] : []);

const SECTIONS = ['at_risk', 'how_it_works', 'questions'];
const rows = [];
const count = new Map();
const firstCitations = new Map();
for (const f of filings) {
  const run = runs.get(f.t);
  if (!run) { console.error('no run for', f.t); continue; }
  const evidence = await evidenceFor(run.repo, run.commit);
  const person = evidence.labelToIndex.get(run.person);
  // Which filing of its run this is: the first unless the run's first check says otherwise.
  const total = f.res[0] + f.res[1];
  const nth = run.checks.length > 1 && (rows.some(r => r.t === f.t) || (run.checks[0].claims !== total && run.checks[1].claims === total)) ? 2 : 1;
  const seen = await shownBefore(evidence, person, run, nth, firstCitations.get(f.t) || []);
  const args44 = await asNow(evidence, f.args);
  const cut = [];
  for (const c of citedIn(args44)) if (await cutShort(evidence, c)) cut.push(flat(c.quote).slice(0, 40));
  const { brief, rejected, counts } = await checkBrief(args44, evidence, seen, { leaving: person });
  if (nth === 1) firstCitations.set(f.t, SECTIONS.flatMap(s => brief[s]).flatMap(x => x.citations).filter(c => c.type === 'file'));
  const kept = [...SECTIONS.flatMap(s => brief[s].map(x => ({ section: s, text: x.claim ?? x.question, citations: x.citations }))), ...(brief.successor?.contributor ? [{ section: 'successor', text: brief.successor.reason, citations: brief.successor.citations }] : [])];
  rows.push({ t: f.t, v: f.v, repo: run.repo, set: run.set, nth, recorded: { claims: total, refused: f.res[1] }, claims: counts.claims, refused: counts.rejected, kept, rejected: rejected.map(r => ({ section: r.section, text: r.text, kinds: r.kinds, reasons: r.reasons, ...(r.reasons.some(x => cut.some(q => flat(x).includes(q))) ? { cut: true } : {}) })) });
  for (const r of rejected) for (const k of new Set(r.kinds)) count.set(k, (count.get(k) || 0) + 1);
}
const sum = k => rows.reduce((n, r) => n + k(r), 0);
console.log(JSON.stringify({ filings: rows.length, claims: sum(r => r.claims), refused: sum(r => r.refused), recordedClaims: sum(r => r.recorded.claims), recordedRefused: sum(r => r.recorded.refused), filingsWithARefusal: rows.filter(r => r.refused).length }));
console.log(Object.fromEntries([...count].sort((a, b) => b[1] - a[1])));
if (args.list) for (const r of rows) for (const x of r.rejected) console.log(`${r.t} ${r.v} ${r.repo} #${r.nth} ${x.section} ${x.kinds.join('+')}: ${x.text.slice(0, 70)} | ${x.reasons[0].slice(0, 170)}`);
for (const r of rows.filter(r => r.claims !== r.recorded.claims || r.refused !== r.recorded.refused)) console.log(`differs from the trace: ${r.t} ${r.v} ${r.repo} #${r.nth} claims ${r.recorded.claims}->${r.claims} refused ${r.recorded.refused}->${r.refused}`);
if (args.out) writeFileSync(args.out, `${JSON.stringify(rows, null, 1)}\n`);
