// The handover agent, for PUBLIC repositories only.
//  GET  /api/agent  -> whether live runs are possible here, and a one-use ticket.
//  POST /api/agent  {repo, person, ticket, solution} -> the run as JSON lines: its steps, and its spans as they happen.
//  POST /api/agent  {follow, token, ticket, solution} -> one of the fixed follow-up questions on a finished run.
// This endpoint never reads cookies and never has a token: the repository is read anonymously, so a private one is
// simply not found, and nothing private can reach the model or Sentry.
import { randomBytes } from 'node:crypto';
import { parseRepo } from '../scan/repo-url.js';
import { holdings, citedPaths } from '../scan/holdings.js';
import { findDoubts } from '../scan/doubts.js';
import { analyzeRepo } from '../scan/analyze.js';
import { lsRefs, ScanError } from '../scan/gitclient.js';
import { send, refuse, sameOrigin, readJson } from './_lib/http.js';
import { makeGuard, makeTicket, visitor, regionBlocked } from './_lib/agent/guard.js';
import { makeEvidence } from './_lib/agent/evidence.js';
import { runAgent, AgentError } from './_lib/agent/run.js';
import { countRun } from './_lib/agent/signals.js';
import { DEFAULT_MODELS } from './_lib/agent/gemini.js';
import { startSentry, flushSentry, Sentry } from './_lib/agent/sentry.js';
import { watchSpans } from './_lib/spans.js';
import { FOLLOW_UPS, signFollow, openFollow } from './_lib/agent/follow.js';

const MAX_BYTES = 60e6;
const RUN_MS = 240_000; // inside the function's 300 s, so the visitor still gets a message
const guard = makeGuard();
const finished = new Map(); // "owner/repo@head#person" -> run, so the same question costs no quota twice
const localSecret = randomBytes(32).toString('hex');

export function agentConfig(env = process.env) {
  return {
    key: env.GEMINI_API_KEY || null,
    secret: env.SESSION_SECRET || localSecret,
    models: env.GEMINI_MODELS ? env.GEMINI_MODELS.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_MODELS,
  };
}

export default async function handler(req, res) {
  const cfg = agentConfig();
  if (req.method === 'GET') {
    const blocked = regionBlocked(req);
    return send(res, 200, {
      available: !!cfg.key, blocked, models: cfg.models, difficulty: guard.difficulty,
      ...(cfg.key && !blocked ? { ticket: makeTicket(cfg.secret, visitor(req, cfg.secret)) } : {}),
    });
  }
  if (req.method !== 'POST') return refuse(res, 405, 'method', 'Use GET or POST.');
  if (!sameOrigin(req)) return refuse(res, 403, 'origin', 'Start the agent from the Fault Line page.');
  if (!cfg.key) return refuse(res, 503, 'off', 'The agent is not set up on this copy of the site.');
  if (regionBlocked(req)) return refuse(res, 451, 'region', 'Live runs are not offered in the EU, UK or Switzerland: Google’s free tier does not allow it. The real examples work everywhere.');
  const body = await readJson(req, 16_000).catch(() => null); // not JSON, broken or too long: refused below as bad input
  let ref = parseRepo(body?.repo);
  let personId = typeof body?.person === 'string' && /^c\d{1,5}$/.test(body.person) ? body.person : null;
  let follow = null;
  if (body?.follow !== undefined) {
    // Everything but the choice of question comes from the token this server signed.
    const id = typeof body.follow === 'string' ? body.follow : '';
    const from = Object.hasOwn(FOLLOW_UPS, id) && typeof body.token === 'string' ? openFollow(cfg.secret, body.token) : null;
    if (!from) return refuse(res, 400, 'bad_follow', 'That follow-up has expired. Run the agent again to ask it.');
    ref = parseRepo(from.repo); personId = from.personId;
    follow = { id, question: FOLLOW_UPS[id], claims: from.claims, head: from.head, conversationId: from.conversationId };
  }
  if (!ref || !personId) return refuse(res, 400, 'bad_input', 'Choose a public repository and a contributor.');
  const plain = v => (typeof v === 'string' ? v : '');
  const no = guard.admit({ secret: cfg.secret, who: visitor(req, cfg.secret), ticket: plain(body.ticket), solution: plain(body.solution) });
  if (no) return refuse(res, no.status, no.code, no.message);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const write = message => res.write(`${JSON.stringify(message)}\n`);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(new AgentError('timeout', 'The run took too long. Try a smaller repository, or a real example.')), RUN_MS);
  res.on('close', () => abort.abort(new AgentError('left', 'The visitor left.')));
  startSentry();
  let free = false; // no model was asked: the run does not count against the day's shared total
  try {
    free = (await traced(req.headers, () => runFor({ cfg, ref, personId, write, signal: abort.signal, follow }))) === 'cached';
  } catch (e) {
    const known = e instanceof AgentError || e instanceof ScanError;
    free = e instanceof ScanError || e?.code === 'nothing_to_hand_over' || e?.code === 'bad_person';
    if (!known) { console.error('agent failed:', e?.name, e?.stack?.split('\n')[1]?.trim()); Sentry.captureException(e, { tags: { agent_error: 'server' } }); }
    write({ type: 'error', code: known ? e.code : 'server', message: known ? e.message : 'The agent failed on our side. The real examples still work.', traceId: e?.traceId });
  } finally {
    clearTimeout(timer);
    guard.done({ refund: free });
    await flushSentry();
    res.end();
  }
}

/**
 * One request = one trace: the website's span (when the browser sent its trace header) -> this request -> the scan,
 * the agent, its model calls, tool calls and check. The header only links the two: whether the run is recorded is
 * decided here (see the sampler in sentry.js), and the page sends no baggage, so none is read.
 */
export function traced(headers, fn) {
  return Sentry.withIsolationScope(() => Sentry.continueTrace(
    { sentryTrace: headers['sentry-trace'], baggage: undefined },
    () => Sentry.startSpan({ op: 'http.server', name: 'POST /api/agent', forceTransaction: true, attributes: { 'http.request.method': 'POST', 'http.route': '/api/agent' } }, fn)));
}

/** Scan the repository anonymously, then run the agent on it. at: a fixed commit, used by the test set only. */
const PHASES = { download: 'download the history', analyse: 'read the git objects', history: 'replay the commits', imports: 'read imports from source files', graph: 'work out who holds what' };

export async function runFor(asked) {
  const kind = asked.follow ? 'follow_up' : 'brief';
  // The page shows the visitor the trace of their own run, span by span: what Sentry is sent, cut down the same way.
  const watch = watchSpans(Sentry, Sentry.getActiveSpan(), span => asked.write({ type: 'span', span }));
  try {
    const outcome = await produce({ ...asked, watch });
    countRun(outcome, kind);
    return outcome;
  } catch (e) {
    countRun((asked.signal?.aborted && asked.signal.reason?.code) || e?.code || 'internal_error', kind);
    throw e;
  } finally { watch.stop(); }
}

/** -> 'ok', or 'cached' when this instance already had the answer. */
async function produce({ cfg, ref, personId, write, signal, fetchImpl, at = null, follow = null, limits, watch }) {
  write({ type: 'progress', message: 'Reading the public repository' });
  const net = { fetchImpl, signal };
  // Anonymous: a private repository is "not found" here and nothing follows. A follow-up asks again, then reads the
  // commit its brief was about.
  const newest = at ? null : (await lsRefs(ref, net)).head;
  const head = follow?.head || at || newest;
  const cacheKey = `${ref.owner}/${ref.repo}@${head}#${personId}#${follow?.id || ''}`.toLowerCase();
  if (finished.has(cacheKey)) {
    const run = finished.get(cacheKey);
    // A new follow-up token each time: the stored one expires after a day, the stored run does not.
    write({ type: 'result', run: { ...run, cached: true, ...(follow || !cfg.secret ? {} : { followToken: signFollow(cfg.secret, run, personId) }) } });
    return 'cached';
  }

  let seenByScan = null;
  const result = await Sentry.startSpan({ op: 'fault_line.scan', name: 'scan repository', attributes: { 'fault_line.repo': `${ref.owner}/${ref.repo}` } }, async () => {
    // Where the scan's time goes: a child span for each phase the scanner reports. The names are fixed words, so nothing
    // from the repository travels with them. ('refs' does nothing here: the head is already known.)
    let phase = null; let stage = 'refs';
    const onProgress = p => {
      if (p.stage !== stage) { phase?.end(); stage = p.stage; phase = Sentry.startInactiveSpan({ op: 'fault_line.scan.phase', name: PHASES[stage] || stage }); }
      write({ type: 'progress', message: p.message });
    };
    try {
      return await analyzeRepo(ref, { at: head, fetchImpl, signal, maxBytes: MAX_BYTES, onProgress, inspect: x => { seenByScan = x; } });
    } finally { phase?.end(); }
  });
  const person = result.people.findIndex(p => p.id === personId);
  if (person < 0) throw new AgentError('bad_person', 'That contributor is not in this repository.');
  const evidence = makeEvidence({ ref, result, ...seenByScan, fetchImpl, signal });

  // What their own comments and commit messages admit is still open, from what the scan already read. No model is needed for
  // it, so the visitor gets the first of them now, to read while the agent works; or, with none, the file that ranks highest.
  let doubts = null;
  if (!follow) {
    // An extra: a run is not lost because this search failed.
    try { doubts = findDoubts({ scan: result, ...seenByScan, who: person, scrub: evidence.scrub, keep: [ref.owner, ref.repo] }); }
    catch (e) { console.error('doubts failed:', e?.name); Sentry.captureException(e, { tags: { agent_error: 'doubts' } }); }
    const doubt = doubts?.items[0] ?? null;
    const file = doubt ? null : holdings(result, seenByScan.walk, seenByScan.order, person, { top: 1 }).files[0] ?? null;
    if (doubt || file) write({ type: 'early', repo: `${ref.owner}/${ref.repo}`, head, person: result.people[person].label, inactive: !!result.people[person].inactive, doubt, file });
  }

  const run = await runAgent({
    evidence, person, key: cfg.key, models: cfg.models, repo: `${ref.owner}/${ref.repo}`, signal, fetchImpl, limits,
    conversationId: follow?.conversationId || `run_${randomBytes(9).toString('hex')}`, follow,
    emit: step => write(step.doing ? { type: 'doing', message: step.doing } : { type: 'step', step }),
  });
  // What the leaver holds alone, ranked for whoever takes over. Counted from the history: no model is asked.
  if (!follow) run.holdings = holdings(result, seenByScan.walk, seenByScan.order, person, { include: citedPaths(run.brief) });
  if (doubts) run.doubts = doubts;
  if (!follow && cfg.secret) run.followToken = signFollow(cfg.secret, run, personId);
  // With the run, so that the same question answered from memory shows the trace it was answered with.
  const spans = watch.spans();
  if (spans.length) run.spans = spans;
  finished.set(cacheKey, run);
  if (finished.size > 30) finished.delete(finished.keys().next().value);
  write({ type: 'result', run });
  return 'ok';
}
