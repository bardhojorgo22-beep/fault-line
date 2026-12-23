// What the evaluation scripts share: the request ledger, the caps, the pacing and the arithmetic.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify } from '../api/_lib/agent/gemini.js';
import { GRADER_MODEL, INDEPENDENT_MODEL } from './grader.mjs';

export const RESULTS = fileURLToPath(new URL('./results/', import.meta.url));
export const LEDGER = `${RESULTS}ledger.jsonl`;
export const GEMINI_HOST = 'https://generativelanguage.googleapis.com/';
export const WRITER_MODEL = 'gemini-3.5-flash-lite';
export const PER_MINUTE = 11; // all Gemini requests from the evaluation together: under 12 a minute

/** Gemini's daily quotas turn over at midnight Pacific time. */
export const quotaDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

/** A request counts against the writer cap if the writer sent it (any model) or it went to the writer's model. */
export const countsAsWriter = e => e.role === 'writer' || e.model === WRITER_MODEL;

export function readLedger(path = LEDGER) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}
const append = (path, entry) => { mkdirSync(dirname(path), { recursive: true }); appendFileSync(path, `${JSON.stringify(entry)}\n`); };
/** Requests sent (not the lines that only record a failure). */
export const sent = entries => entries.filter(e => !e.fail);

export const usedOnDay = (entries, day, pick) => sent(entries).filter(e => quotaDay(e.t) === day && pick(e)).length;

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * fetch for a run: requests to Gemini are counted in the ledger, held to the caps and paced; everything else passes.
 *  budget: how many writer requests may still be sent. onStop(reason, model): the run must end (cap or daily quota).
 */
export function meteredFetch({ ledger = LEDGER, run = '', budget = Infinity, perMinute = PER_MINUTE, independentCap = 15, onStop = () => {}, fetchImpl = fetch, now = Date.now } = {}) {
  const stats = { requests: 0, writerRequests: 0, pacedMs: 0, failures: {}, byModel: {} };
  const stop = (reason, model) => {
    onStop(reason, model);
    return Object.assign(new Error(reason), { code: 'eval_stop' });
  };
  const metered = async (url, init) => {
    if (!String(url).startsWith(GEMINI_HOST)) return fetchImpl(url, init);
    const body = JSON.parse(init.body);
    const names = (body.tools || []).map(t => t.name);
    const entry = { model: body.model, role: names.includes('submit_brief') ? 'writer' : 'reader' };
    if (countsAsWriter(entry) && stats.writerRequests >= budget) throw stop('request cap', entry.model);
    if (entry.model === INDEPENDENT_MODEL && usedOnDay(readLedger(ledger), quotaDay(now()), e => e.model === entry.model) >= independentCap) throw stop(`cap of ${independentCap} requests a day on ${entry.model}`, entry.model);
    for (;;) {
      const recent = sent(readLedger(ledger)).filter(e => now() - e.t < 60000).map(e => e.t).sort((a, b) => a - b);
      if (recent.length < perMinute) break;
      const wait = 60000 - (now() - recent[recent.length - perMinute]) + 200;
      stats.pacedMs += wait;
      await sleep(wait);
    }
    // Written down before it is sent, with nothing awaited since the check, so that two requests cannot share a place.
    append(ledger, { t: now(), ...entry, run });
    stats.requests++;
    if (countsAsWriter(entry)) stats.writerRequests++;
    stats.byModel[entry.model] = (stats.byModel[entry.model] || 0) + 1;
    const res = await fetchImpl(url, init);
    if (!res.ok) {
      const error = classify(res.status, await res.clone().json().catch(() => null), res.headers);
      stats.failures[error.code] = (stats.failures[error.code] || 0) + 1;
      append(ledger, { t: now(), ...entry, run, fail: error.code, status: res.status });
      // The two models every run leans on. The writer's third choice running out is the agent's to handle.
      if (error.code === 'daily_quota' && (entry.model === WRITER_MODEL || entry.model === GRADER_MODEL)) throw stop(`daily quota of ${entry.model}`, entry.model);
    }
    return res;
  };
  metered.stats = stats;
  return metered;
}

// ---- arithmetic for the summary ----
export const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Numbers only: a run that does not have a value (no brief, not graded) is left out, never counted as 0. */
export function stats(values) {
  const xs = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  return xs.length ? { n: xs.length, mean: mean(xs), median: median(xs), min: Math.min(...xs), max: Math.max(...xs), total: xs.reduce((a, b) => a + b, 0) } : { n: 0 };
}

/** One finished run and its grade -> the numbers the summary reads. Nothing is estimated: what is missing stays null. */
export function metricsOf({ run, failed, grade, totalMs }) {
  if (!run) return { ok: false, error: failed?.code ?? 'unknown', traceId: failed?.traceId ?? null, totalMs };
  const first = run.checks?.[0];
  const claimsOnly = (grade?.items || []).filter(i => i.section !== 'questions');
  const questions = (grade?.items || []).filter(i => i.section === 'questions');
  const graded = claimsOnly.length > 0 && !grade.failed;
  const count = (list, v) => list.filter(i => i.verdict === v).length;
  const gradedClaims = claimsOnly.filter(i => i.verdict);
  // The agent's own second reader left its verdict on each claim it kept. Items are graded in this same order.
  const own = ['at_risk', 'how_it_works'].flatMap(s => run.brief[s] || []);
  const compared = graded ? own.map((c, i) => [c.support, claimsOnly[i]?.verdict]).filter(([a, b]) => a && b) : [];
  return {
    ok: true,
    claimsTotal: run.tally.kept + run.tally.thrownOut,
    claimsKept: run.tally.kept,
    claimsLeftOut: run.tally.thrownOut,
    gradedClaims: graded ? gradedClaims.length : null,
    fullyShown: graded ? count(gradedClaims, 'shown') : null,
    partlyShown: graded ? count(gradedClaims, 'partly') : null,
    notShown: graded ? count(gradedClaims, 'not_shown') : null,
    shareFullyShown: graded && gradedClaims.length ? (100 * count(gradedClaims, 'shown')) / gradedClaims.length : null,
    questionsGraded: graded ? questions.filter(i => i.verdict).length : null,
    questionsShown: graded ? count(questions, 'shown') : null,
    sameAsOwnReader: graded ? compared.filter(([a, b]) => a === b).length : null,
    comparedWithOwnReader: graded ? compared.length : null,
    ownReaderShown: run.tally.shown,
    ownReaderPartly: run.tally.partly,
    unsupportedFirst: first ? first.rejected + (first.support?.notShown ?? 0) : null,
    unsupportedFirstByGit: first?.rejected ?? null,
    unsupportedFirstByReader: first?.support?.notShown ?? null,
    claimsFirst: first?.claims ?? null,
    successorNamed: run.brief.successor?.contributor ? 1 : 0,
    inputTokens: run.usage.input,
    outputTokens: run.usage.output,
    modelCalls: run.usage.calls,
    toolCalls: run.toolCalls,
    agentSeconds: run.ms / 1000,
    waitSeconds: run.waitMs / 1000,
    totalSeconds: totalMs === undefined ? null : totalMs / 1000,
    models: run.models,
    traceId: run.traceId,
  };
}
