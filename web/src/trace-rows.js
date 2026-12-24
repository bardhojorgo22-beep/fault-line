// A run as the rows of a waterfall, from its Sentry spans (saved runs, and a visitor's own as it happens) or, without
// them, from the steps the agent reported (follow-ups saved without spans, and a copy of the site without Sentry).
// No DOM here, so that it can be tested by hand.
//
// A row: { key, kind, bar, title, note, at, ms, open, depth, bad, gate, spans, steps }. at and ms are on the run's own
// clock. bad is what went wrong, in words, or null. gate marks the two checks.
import { num, plural } from './dom.js';

export const FAILURE = { daily_quota: 'out of free requests for the day', rate_limit: 'too many requests that minute', overloaded: 'overloaded', timeout: 'no answer in time', network: 'unreachable' };
const JUDGE = 'support-judge';

const attr = (span, key) => span?.attributes?.[key];

/* What a wait was for, from the agent's own words for it: a limit of the free tier, or a model that did not answer. */
const WAITS = [
  { is: /overloaded/, row: 'the model was overloaded', line: 'because a model was overloaded' },
  { is: /timeout/, row: 'no answer in time', line: 'because a model gave no answer in time' },
  { is: /network/, row: 'the model was unreachable', line: 'because a model could not be reached' },
  { is: /rate limit|requests/, row: 'the free tier’s limit', line: 'for the free tier’s limits' },
];
const UNSAID = { row: 'then tries again', line: 'before another try' };
/** reason: a wait's reason, as its span and its step carry it. -> { row, line }: the words for a row, and for a sentence. */
export const waitedFor = reason => (reason ? WAITS.find(w => w.is.test(reason)) || UNSAID : WAITS.at(-1)); // every version since the first gives one
const waitReason = s => attr(s, 'fault_line.wait.reason') || s.name.replace(/^wait(: )?/, '');
const end = x => x.at + x.ms;

/** A string attribute that holds JSON may have been cut short: read one string field out of what is left. */
function field(text, name) {
  const m = new RegExp(`"${name}":"((?:[^"\\\\]|\\\\.)*)"`).exec(String(text ?? ''));
  if (!m) return null;
  try { return JSON.parse(`"${m[1]}"`); } catch { return null; }
}

const unescape = s => { try { return JSON.parse(`"${s}"`); } catch { return s; } };

/** The second reader's verdicts in a decide span, as far as they are there: item number -> { choice, reason }. */
export function verdicts(span) {
  const out = new Map();
  for (const m of String(attr(span, 'gen_ai.output.messages') ?? '').matchAll(/"item_(\d+)":\{"type":"choice","choice":"(\w+)","reason":"((?:[^"\\]|\\.)*)"/g)) {
    out.set(Number(m[1]), { choice: m[2], reason: unescape(m[3]) });
  }
  return out;
}

/** The claims a decide span was asked about, as far as they are there: item number -> the claim's words. */
export function judgedTexts(span) {
  const out = new Map();
  // The attribute is JSON, so the line breaks between items are written as \n.
  for (const m of String(attr(span, 'gen_ai.input.messages') ?? '').matchAll(/(?:"state":"|\\n\\n)(\d+)\. (?:Claim|Question): ((?:[^"\\]|\\[^n])*)\\n/g)) {
    out.set(Number(m[1]), unescape(m[2]));
  }
  return out;
}

/** The readings that answered, in the order they were asked. */
const readings = spans => spans.filter(s => s.op === 'gen_ai.decide' && s.ok && !attr(s, 'fault_line.request.cancelled')).sort((a, b) => a.at - b.at);

/**
 * A saved run's spans are cut, so the words of the later items in the first reading may be missing. The items are then the
 * brief's own claims in order (at risk, then what the code does), less those a later reading added, and that is only
 * trusted when the counts and every verdict agree with it. -> { span, claims: Map item number -> claim }, or null.
 */
function firstReading(spans, brief) {
  const claims = [...(brief.at_risk || []), ...(brief.how_it_works || [])];
  const [first, ...later] = readings(spans);
  const judge = spans.find(s => s.id === first?.parent);
  const judged = Number(attr(judge, 'claims_judged'));
  if (!judged) return null;
  const added = new Set();
  for (const d of later) {
    const texts = judgedTexts(d);
    // A later reading whose words are cut may have added claims that cannot be told apart from the first ones.
    if (texts.size !== Number(attr(spans.find(s => s.id === d.parent), 'claims_judged'))) return null;
    for (const t of texts.values()) added.add(t);
  }
  const queue = claims.filter(c => !added.has(c.claim));
  // Exactly the struck ones are missing from the brief. One dropped for any other reason would shift the places.
  if (judged - queue.length !== Number(attr(judge, 'claims_not_shown'))) return null;
  const v = verdicts(first);
  const texts = judgedTexts(first);
  const found = new Map();
  let at = 0;
  for (let k = 1; k <= judged && v.has(k); k++) {
    if (v.get(k).choice === 'not_shown') continue;
    const claim = queue[at++];
    if (!claim || (claim.support && claim.support !== v.get(k).choice) || (texts.has(k) && texts.get(k) !== claim.claim)) return null;
    found.set(k, claim);
  }
  return { span: first, claims: found };
}

/** The words of each item a reading was asked about: from the span, and where that is cut, from the brief. */
export function itemTexts(decide, spans, brief) {
  const texts = judgedTexts(decide);
  const first = spans?.length && brief ? firstReading(spans, brief) : null;
  if (first?.span.id === decide.id) for (const [k, claim] of first.claims) if (!texts.has(k)) texts.set(k, claim.claim);
  return texts;
}

/** Why the second reader marked a claim "partly": claim text -> its reason. */
export function readerReasons(spans, brief) {
  const found = new Map();
  if (!spans?.length || !brief) return found;
  const byText = new Map([...(brief.at_risk || []), ...(brief.how_it_works || [])].map(c => [c.claim, c]));
  const take = (claim, v) => { if (claim?.support === 'partly' && v?.choice === 'partly') found.set(claim.claim, v.reason); };
  for (const d of readings(spans)) { const v = verdicts(d); for (const [k, text] of judgedTexts(d)) take(byText.get(text), v.get(k)); }
  const first = firstReading(spans, brief);
  for (const [k, claim] of first?.claims || []) take(claim, verdicts(first.span).get(k));
  return found;
}

/* Words for rows */

/** ['read_file', 'read_file', 'file_history'] -> 'read_file ×2, file_history' */
export function counted(names) {
  const n = new Map();
  for (const name of names) n.set(name, (n.get(name) || 0) + 1);
  return [...n].map(([name, k]) => (k > 1 ? `${name} ×${k}` : name)).join(', ');
}

const asks = names => {
  if (!names.length) return 'Model answers in text';
  if (names.includes('submit_brief')) return 'Model writes the note';
  return `Model asks: ${counted(names)}`;
};
const gitCheck = (held, refused) => (refused ? `Git check: ${held} hold, ${refused} refused` : `Git check: all ${held} hold`);
const readerTitle = (shown, partly, struck) => `Second reader: ${[`${shown} shown`, partly ? `${partly} partly` : null, struck ? `${struck} struck` : null].filter(Boolean).join(', ')}`;
const shortPath = paths => {
  const names = [...new Set(paths.filter(Boolean))];
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
};

/** "4.4k tokens, 3.5-flash-lite": the part that differs from row to row first, where a narrow column still shows it. */
const modelNote = (model, tokens) => [tokens ? `${tokens < 1000 ? tokens : `${(tokens / 1000).toFixed(1)}k`} tokens` : null, model.replace(/^gemini-/, '')].filter(Boolean).join(', ');
const row = o => ({ note: '', open: false, bad: null, gate: false, spans: [], steps: [], depth: 0, ...o });

/** Tool rows that ran side by side are one row, which opens into its parts. */
function grouped(rows) {
  const out = [];
  let run = [];
  let asked = false; // tools run before the first model call are the facts every run gathers
  const flush = () => {
    if (run.length === 1) out.push(run[0]);
    else if (run.length) {
      const at = Math.min(...run.map(r => r.at));
      out.push(row({
        key: `group:${run[0].key}`, kind: 'tool', bar: run.some(r => r.bad) ? 'bad' : 'tool',
        title: asked ? counted(run.map(r => r.tool)) : `Facts first: ${run.length} tools, no model`,
        note: asked ? shortPath(run.map(r => r.path)) : 'their files, fix commits, comments',
        at, ms: Math.max(...run.map(end)) - at, open: run.some(r => r.open), depth: run[0].depth,
        bad: run.some(r => r.bad) ? 'failed' : null, parts: run,
        spans: run.flatMap(r => r.spans), steps: run.flatMap(r => r.steps),
      }));
    }
    run = [];
  };
  for (const r of rows) {
    if (run.length && (r.kind !== 'tool' || r.depth !== run[0].depth)) flush();
    if (r.kind === 'tool') { run.push(r); continue; }
    if (r.kind === 'model') asked = true;
    out.push(r);
  }
  flush();
  return out;
}

/** The step that reports a tool call: the same tool and file, else the same tool. Each step is used once. */
function takeStep(pool, name, path) {
  let i = pool.findIndex(s => s.label === (path ? `${name} ${path}` : name));
  if (i < 0) i = pool.findIndex(s => s.label.split(' ')[0] === name);
  return i < 0 ? null : pool.splice(i, 1)[0];
}

/** spans: as the page gets them, finished or still running. steps: the agent's own report, for words the spans lack. */
export function rowsFromSpans(spans, steps = []) {
  const byId = new Map(spans.map(s => [s.id, s]));
  const children = new Map();
  for (const s of [...spans].sort((a, b) => a.at - b.at)) {
    const parent = byId.has(s.parent) ? s.parent : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(s);
  }
  const tools = steps.filter(s => s.kind === 'tool');
  // Model steps are reported as each call ends, so they are matched in that order.
  const modelSteps = steps.filter(s => s.kind === 'model');
  const calls = spans.filter(s => s.op === 'gen_ai.chat' && !s.open && !attr(s, 'fault_line.request.cancelled') && !byId.get(s.parent)?.name?.includes(JUDGE)).sort((a, b) => end(a) - end(b));
  const stepOfCall = new Map(calls.map((s, i) => [s.id, modelSteps[i]]));
  const under = s => [s, ...(children.get(s.id) || []).flatMap(under)];

  const rows = [];
  const walk = (s, depth) => {
    const base = { key: s.id, at: s.at, ms: s.ms, open: !!s.open, depth, spans: [s] };
    const inner = children.get(s.id) || [];
    const failed = !s.ok;
    if (s.op === 'http.server') { for (const c of inner) walk(c, depth); return; }
    if (s.op === 'fault_line.scan') {
      rows.push(row({ ...base, kind: 'scan', bar: failed ? 'bad' : 'other', title: 'Reads the repository', note: 'history and imports, no model', bad: failed ? 'failed' : null, spans: under(s) }));
    } else if (s.op === 'gen_ai.invoke_agent' && !s.name.includes(JUDGE)) {
      rows.push(row({ ...base, kind: 'agent', bar: failed ? 'bad' : 'agent', title: s.open ? 'The agent is working' : 'The agent', note: 'invoke_agent', bad: failed ? 'failed' : null }));
      for (const c of inner) walk(c, depth + 1);
    } else if (s.op === 'gen_ai.invoke_agent') {
      const n = key => Number(attr(s, key)) || 0;
      const struck = n('claims_not_shown');
      const unavailable = failed && attr(s, 'claims_judged') === undefined;
      rows.push(row({
        ...base, kind: 'judge', gate: true, bar: unavailable || struck ? 'bad' : 'check', spans: under(s),
        title: s.open ? 'Second reader is reading' : unavailable ? 'Second reader unavailable' : readerTitle(n('claims_shown'), n('claims_partly_shown'), struck),
        note: 'a second model', bad: unavailable ? 'failed' : struck ? 'struck' : null,
      }));
    } else if (s.op === 'fault_line.verify') {
      const total = Number(attr(s, 'claims_total')) || 0;
      const refused = Number(attr(s, 'claims_unsupported')) || 0;
      rows.push(row({ ...base, kind: 'check', gate: true, bar: refused ? 'bad' : 'check', title: s.open ? 'Git check is running' : gitCheck(total - refused, refused), note: 'a program, no model', bad: refused ? 'refused' : null }));
    } else if (s.op === 'gen_ai.execute_tool' && s.name.endsWith('submit_brief')) {
      rows.push(row({ ...base, kind: 'file', bar: failed ? 'bad' : 'other', title: 'The note is filed', note: 'submit_brief, then both checks', bad: failed ? 'failed' : null }));
      for (const c of inner) walk(c, depth + 1);
    } else if (s.op === 'gen_ai.execute_tool') {
      const name = attr(s, 'gen_ai.tool.name') || s.name.replace(/^execute_tool /, '');
      const path = field(attr(s, 'gen_ai.tool.call.arguments'), 'path');
      const step = s.open ? null : takeStep(tools, name, path);
      rows.push(row({ ...base, kind: 'tool', tool: name, path, bar: failed ? 'bad' : 'tool', title: name, note: [path, step?.detail].filter(Boolean).join(': '), bad: failed ? 'failed' : null, steps: step ? [step] : [] }));
    } else if (s.op === 'gen_ai.chat' || s.op === 'gen_ai.decide') {
      // The slower of two identical requests: not an event of the run, though it stays in the list of all spans.
      if (attr(s, 'fault_line.request.cancelled')) return;
      const step = stepOfCall.get(s.id);
      const model = s.name.split(' ')[1] || 'model';
      const names = [...String(attr(s, 'gen_ai.output.messages') ?? '').matchAll(/"type":"tool_call","id":"(?:[^"\\]|\\.)*","name":"(\w+)"/g)].map(m => m[1]);
      const detail = /^asked for (.*)$/.exec(step?.detail || '')?.[1];
      rows.push(row({
        ...base, kind: 'model', bar: failed ? 'bad' : 'model', note: modelNote(model, Number(attr(s, 'gen_ai.usage.total_tokens'))), steps: step ? [step] : [],
        title: s.open ? 'Model is thinking' : failed ? `Model call failed: ${FAILURE[attr(s, 'error.type')] || 'an error'}` : asks(names.length ? names : detail ? detail.split(', ') : []),
        bad: failed ? 'failed' : null,
      }));
    } else if (s.op === 'fault_line.wait') {
      rows.push(row({ ...base, kind: 'wait', bar: 'wait', title: `Waits: ${waitedFor(waitReason(s)).row}`, note: waitReason(s) }));
    } else {
      rows.push(row({ ...base, kind: 'other', bar: failed ? 'bad' : 'other', title: s.name, spans: under(s), bad: failed ? 'failed' : null }));
    }
  };
  for (const s of children.get(null) || []) walk(s, 0);
  // A change of model is not a span of its own.
  for (const s of steps.filter(x => x.kind === 'switch')) {
    const at = rows.findIndex(r => r.at >= s.at);
    rows.splice(at < 0 ? rows.length : at, 0, row({ key: `switch:${s.n}`, kind: 'switch', bar: 'tool', title: s.label, note: s.detail || '', at: s.at, ms: 0, depth: 1, steps: [s] }));
  }
  return grouped(rows);
}

/** The same rows from the agent's own steps. A step's `at` is when it ended. */
// The same failures as a step words them for the agent's own log, shortened to the words the spans are read with.
const SAID = { 'its free requests for today are used up': FAILURE.daily_quota, 'too many requests this minute for the free tier': FAILURE.rate_limit, 'it was overloaded and refused': FAILURE.overloaded, 'it could not be reached': FAILURE.network };
const said = detail => { const why = String(detail || '').replace(/^[^:]*: /, ''); return SAID[why] || why; };
export function rowsFromSteps(steps) {
  const rows = [];
  for (const s of steps) {
    const ms = s.ms || 0;
    const base = { key: `step:${s.n}`, at: Math.max(0, (s.at || 0) - ms), ms, steps: [s] };
    const failed = s.status === 'error';
    if (s.kind === 'model') {
      const detail = /^asked for (.*)$/.exec(s.detail || '')?.[1];
      rows.push(row({ ...base, kind: 'model', bar: failed ? 'bad' : 'model', note: modelNote(s.label), bad: failed ? 'failed' : null,
        title: failed ? `Model call failed: ${said(s.detail)}` : asks(detail ? detail.split(', ') : []) }));
    } else if (s.kind === 'tool') {
      const [name, ...path] = s.label.split(' ');
      rows.push(row({ ...base, kind: 'tool', tool: name, path: path.join(' '), bar: failed ? 'bad' : 'tool', title: name, note: [path.join(' '), s.detail].filter(Boolean).join(': '), bad: failed ? 'failed' : null }));
    } else if (s.kind === 'check' && s.label.startsWith('Checked')) {
      const total = Number(/\d+/.exec(s.label)?.[0]) || 0;
      const refused = Number(/(\d+) do not/.exec(s.detail || '')?.[1]) || 0;
      rows.push(row({ ...base, kind: 'check', gate: true, bar: refused ? 'bad' : 'check', title: gitCheck(total - refused, refused), note: 'a program, no model', bad: refused ? 'refused' : null }));
    } else if (s.kind === 'check') {
      const m = /(\d+) shown by their quotes, (\d+) partly, (\d+) not/.exec(s.detail || '');
      const struck = m ? Number(m[3]) : 0;
      rows.push(row({ ...base, kind: 'judge', gate: true, bar: failed ? 'bad' : 'check', note: /nothing new/.test(s.label) ? 'nothing new to read' : 'a second model',
        title: m ? readerTitle(Number(m[1]), Number(m[2]), struck) : s.label, bad: failed ? (m ? 'struck' : 'failed') : null }));
    } else {
      rows.push(row({ ...base, kind: s.kind === 'wait' ? 'wait' : 'switch', bar: s.kind === 'wait' ? 'wait' : 'tool', title: s.kind === 'wait' ? `Waits: ${waitedFor(s.detail).row}` : s.label, note: s.detail || '' }));
    }
  }
  return grouped(rows);
}

export const seconds = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms < 1 ? '<1 ms' : `${Math.round(ms)} ms`);

/** The few things a reader looks for in a trace, counted from the run's own spans. */
export function reading(spans) {
  const byId = new Map(spans.map(s => [s.id, s]));
  const asked = spans.filter(s => s.op === 'gen_ai.chat' || s.op === 'gen_ai.decide'); // recordings before v37 read with chat
  const chats = asked.filter(s => !s.attributes['fault_line.request.cancelled']); // the slower of two identical requests
  const reads = chats.filter(s => s.op === 'gen_ai.decide' || byId.get(s.parent)?.name?.includes(JUDGE));
  const writes = chats.filter(s => !reads.includes(s));
  const tools = spans.filter(s => s.op === 'gen_ai.execute_tool' && !s.name.endsWith('submit_brief'));
  const checks = spans.filter(s => s.op === 'fault_line.verify');
  const judges = spans.filter(s => s.op === 'gen_ai.invoke_agent' && s.name.includes(JUDGE));
  const agent = spans.find(s => s.op === 'gen_ai.invoke_agent' && !s.name.includes(JUDGE));
  const ms = list => list.reduce((n, s) => n + s.ms, 0);
  const total = (list, key) => list.reduce((n, s) => n + (Number(s.attributes[key]) || 0), 0);
  const lines = [];
  if (agent && writes.length) lines.push(`${plural(writes.length, 'call')} to the writing model took ${seconds(ms(writes))} of the agent’s ${seconds(agent.ms)}; the slowest took ${seconds(Math.max(...writes.map(s => s.ms)))}. ${plural(tools.length, 'tool call')} took ${seconds(ms(tools))} in all.`);
  if (checks.length) {
    const rejected = total(checks, 'claims_unsupported');
    const struck = total(judges, 'claims_not_shown');
    const first = `${checks.length > 1 ? `Over ${checks.length} filings, the` : 'The'} program’s check rejected ${rejected ? plural(rejected, 'claim') : 'no claims'}`;
    lines.push(!judges.length ? `${first}.`
      : struck ? `${first} and the second reader ${num(struck)}, which took ${seconds(ms(reads))} to read.`
        : `${first}${rejected ? ', and the second reader struck none' : ', and the second reader struck none either'}; it took ${seconds(ms(reads))} to read.`);
  }
  const failed = chats.filter(s => !s.ok);
  if (failed.length) lines.push(`${plural(failed.length, 'model call')} failed (${[...new Set(failed.map(s => FAILURE[s.attributes['error.type']] || 'an error'))].join(', ')}), and the run carried on.`);
  const again = asked.filter(s => s.attributes['fault_line.request.second']).length;
  if (again) lines.push(`${plural(again, 'request')} got no answer in the usual time and ${again > 1 ? 'were' : 'was'} sent a second time.`);
  const waits = spans.filter(s => s.op === 'fault_line.wait');
  const causes = new Map(); // each cause with its own waits, in the order they came
  for (const s of waits) { const why = waitedFor(waitReason(s)).line; causes.set(why, [...(causes.get(why) || []), s]); }
  if (waits.length) lines.push(`It waited ${[...causes].map(([why, list]) => `${seconds(ms(list))} ${why}`).join(' and ')}.`);
  return lines;
}

/**
 * A replay gives each step the same time on screen, however long it took: in a run where one call is most of the clock,
 * the other steps would otherwise flash past. Steps that started at the same moment appear together.
 * -> { ms: how long it plays, at(part from 0 to 1): the time on the run's own clock }
 */
export function pacing(rows, total) {
  const stops = [...new Set(rows.map(r => r.at))].sort((a, b) => a - b);
  if (!stops.length) stops.push(0);
  stops.push(Math.max(total, stops.at(-1)));
  const steps = stops.length - 1;
  return {
    ms: Math.min(8000, Math.max(3000, steps * 400)),
    at(part) {
      const x = Math.min(1, Math.max(0, part)) * steps;
      const i = Math.min(steps - 1, Math.floor(x));
      return stops[i] + (stops[i + 1] - stops[i]) * (x - i);
    },
  };
}

/** A round step for the time axis: at most four or five marks. */
export function tick(total) {
  const rough = total / 3; // few enough that their labels never touch in the narrow column beside a note
  const base = 10 ** Math.floor(Math.log10(Math.max(1, rough)));
  return [1, 2, 5, 10].map(k => k * base).find(k => k >= rough) || base * 10;
}
