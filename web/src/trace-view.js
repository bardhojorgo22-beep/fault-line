// The trace of a run on screen: a waterfall on one clock, each row a step that opens. It fills in while a visitor's own
// run happens, and can be replayed afterwards. The rows come from trace-rows.js; only text ever goes into the page.
import { h, replace, num, plural, reducedMotion } from './dom.js';
import { rowsFromSpans, rowsFromSteps, pacing, tick, seconds, verdicts, itemTexts, reading, FAILURE } from './trace-rows.js';

/** A box that scrolls by itself has to take the keyboard, or what is below its edge cannot be read without a mouse. Only
    while it does scroll: otherwise it would be a stop with nothing to do. */
export function keyboardScroll(box) {
  if (box.scrollHeight > box.clientHeight + 1) box.tabIndex = 0;
  else if (box.getAttribute('tabindex') === '0') box.removeAttribute('tabindex');
}

/* What is inside a row */

const attributeValue = value => h('dd', null, typeof value === 'string' ? value : JSON.stringify(value));
const attributeList = span => {
  const entries = Object.entries(span.attributes);
  return entries.length ? h('dl', null, entries.flatMap(([k, x]) => [h('dt', null, k), attributeValue(x)])) : h('p', { class: 'muted' }, 'No attributes of its own.');
};

/** The spans behind a row, as Sentry has them. */
function sentrySide(spans) {
  if (!spans.length) return null;
  const box = h('div', null);
  const el = h('details', { class: 'ag-raw' }, h('summary', null, spans.length === 1 ? 'The span sent to Sentry' : `The ${spans.length} spans sent to Sentry`), box);
  el.addEventListener('toggle', () => {
    if (!el.open) return;
    if (!box.childNodes.length) replace(box, spans.map(s => h('div', { class: 'ag-span' },
      h('p', null, h('code', null, s.op), ' ', s.name, ' ', h('span', { class: 'ag-ms' }, seconds(s.ms)), s.ok ? null : h('span', { class: 'ag-failed' }, ' error')),
      attributeList(s))));
    box.querySelectorAll('dd').forEach(keyboardScroll);
  });
  return el;
}

const facts = list => h('dl', { class: 'ag-facts-list' }, list.filter(([, v]) => v !== null && v !== undefined && v !== '').flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
const attr = (s, k) => s?.attributes?.[k];

function tokenWords(span, step) {
  const input = attr(span, 'gen_ai.usage.input_tokens') ?? step?.tokens?.input;
  if (input === undefined) return null;
  const cached = attr(span, 'gen_ai.usage.cache_read.input_tokens');
  return `${num(input)} in${cached ? ` (${num(cached)} from cache)` : ''}, ${num(attr(span, 'gen_ai.usage.output_tokens') ?? step?.tokens?.output ?? 0)} out`;
}

const WORDS = { shown: 'shown', partly: 'partly', not_shown: 'struck' };

/** ctx: { rows, checks, spans, brief }, all of this turn. */
function inside(r, ctx) {
  const [span] = r.spans;
  const [step] = r.steps;
  if (r.parts) {
    return [h('ul', { class: 'ag-parts' }, r.parts.map(p => h('li', null, h('code', null, p.title), ' ', p.note, ' ', h('span', { class: 'ag-ms' }, seconds(p.ms))))), sentrySide(r.spans)];
  }
  if (r.kind === 'model') {
    return [facts([
      ['Model', span ? span.name.split(' ')[1] : step?.label],
      ['Tokens', tokenWords(span, step)],
      ['Result', r.bad ? `${FAILURE[attr(span, 'error.type')] || 'failed'}${attr(span, 'http.response.status_code') ? ` (HTTP ${attr(span, 'http.response.status_code')})` : ''}` : step?.detail || r.title],
    ]), sentrySide(r.spans)];
  }
  if (r.kind === 'check') {
    const nth = ctx.rows.filter(x => x.kind === 'check').indexOf(r);
    const refused = (ctx.checks?.[nth]?.reasons || []).filter(x => !/^\w+: a second reader/.test(x));
    return [
      facts([['Claims filed', attr(span, 'claims_total') ?? null], ['Citations checked', attr(span, 'fault_line.verify.citations') ?? null], ['Citations refused', attr(span, 'fault_line.verify.citations_failed') ?? null]]),
      refused.length ? h('ul', { class: 'ag-parts', 'aria-label': 'Why claims were refused' }, refused.map(x => h('li', null, x.replace(/^\w+: /, '')))) : h('p', { class: 'muted' }, 'A program looked up every quoted line, commit and contributor in git.'),
      sentrySide(r.spans),
    ];
  }
  if (r.kind === 'judge') {
    const decide = r.spans.filter(s => s.op === 'gen_ai.decide' && s.ok && !attr(s, 'fault_line.request.cancelled')).at(-1);
    const texts = decide ? itemTexts(decide, ctx.spans, ctx.brief) : new Map();
    const list = decide ? [...verdicts(decide)] : [];
    const judged = Number(attr(span, 'claims_judged')) || 0;
    return [
      list.length
        ? h('ol', { class: 'ag-verdicts', 'aria-label': 'Verdicts' }, list.map(([k, v]) => h('li', { class: `v-${v.choice}` },
          h('strong', null, WORDS[v.choice] || v.choice), ' ', texts.has(k) ? h('span', { class: 'ag-judged' }, texts.get(k), ' ') : h('span', { class: 'muted' }, `Claim ${k}, its words cut from this recording: `), h('span', { class: 'ag-reason' }, v.reason))))
        : h('p', { class: 'muted' }, step?.detail || 'A second model reads each claim beside its own quotes, and nothing else.'),
      list.length && judged > list.length ? h('p', { class: 'muted' }, `${plural(judged - list.length, 'more verdict')}: this recording’s copy of the span is cut short.`) : null,
      sentrySide(r.spans),
    ];
  }
  if (r.kind === 'agent') {
    return [facts([
      ['Model calls', String(ctx.rows.filter(x => x.kind === 'model').length)],
      ['Tokens', tokenWords(span)],
      ['Agent version', attr(span, 'fault_line.agent_version')],
      ['Conversation', attr(span, 'gen_ai.conversation.id')],
    ]), sentrySide([span])];
  }
  if (r.kind === 'scan') {
    return [
      h('p', { class: 'muted' }, 'A program reads the history and the imports. No model is used.'),
      h('ul', { class: 'ag-parts' }, r.spans.slice(1).map(s => h('li', null, s.name, ' ', h('span', { class: 'ag-ms' }, seconds(s.ms))))),
      sentrySide(r.spans),
    ];
  }
  if (r.kind === 'file') {
    const out = String(attr(span, 'gen_ai.tool.call.result') ?? '');
    const back = /"returned_to_model":(true|false)/.exec(out)?.[1];
    return [facts([['Sent back to the model', back === undefined ? null : back === 'true' ? 'yes, to correct what was refused' : 'no']]), sentrySide([span])];
  }
  return [facts([['What happened', r.note || r.title], ['Lasted', seconds(r.ms)]]), sentrySide(r.spans)];
}

/* The waterfall */

// What the colours of the bars mean. The rows say it in words too: a refusal is never only red.
const KEYS = [['model', 'model'], ['tool', 'tool'], ['check', 'passed'], ['bad', 'failed or refused'], ['wait', 'waiting']];
const colourKey = () => h('span', { class: 'ag-legend' }, KEYS.map(([kind, word]) => h('span', null, h('i', { class: `ag-swatch k-${kind}` }), word)));

// A click or a key press anywhere ends a replay: the reader wants the whole picture. A swipe that scrolls is neither.
const ENDS_REPLAY = ['pointerup', 'keydown'];

/** label: what this trace is. legend: say what the colours mean. -> { el, replay, autoplay(), span(), step(), doing(), finish() } */
export function traceView({ label, live = false, legend = false }) {
  const spans = new Map();
  let steps = [];
  let checks = null;
  let brief = null;
  let rows = [];
  let total = 1;
  let ticker = null;
  let replaying = null;
  const items = new Map();

  const list = h('ol', { class: 'ag-rows', 'aria-label': `${label}: steps in order` });
  const axis = h('div', { class: 'ag-axis', 'aria-hidden': 'true' }, h('span', null), legend ? colourKey() : h('span', null), h('span', { class: 'ag-axis-track' }), h('span', null));
  const pending = h('p', { class: 'ag-doing', role: 'status' }); // emptied, never hidden, so a screen reader hears what appears in it
  const replay = h('button', { type: 'button', class: 'quiet ag-replay', hidden: true, onClick: () => (replaying ? stop() : play()) }, 'Replay');
  const el = h('div', { class: 'ag-wf' }, axis, list, pending);

  function item(key) {
    const took = document.createTextNode('');
    const where = h('span', { class: 'sr' });
    const parts = {
      n: h('span', { class: 'ag-n', 'aria-hidden': 'true' }), title: h('span', { class: 'ag-title' }), note: h('span', { class: 'ag-note-in' }),
      bar: h('i', { class: 'ag-bar' }), ms: h('span', { class: 'ag-ms' }, took, where), body: h('div', { class: 'ag-inside' }), took, where,
    };
    parts.details = h('details', null,
      h('summary', null, h('span', { class: 'ag-line' }, parts.n, h('span', { class: 'ag-what' }, parts.title, ' ', parts.note), h('span', { class: 'ag-track', 'aria-hidden': 'true' }, parts.bar), parts.ms)),
      parts.body);
    const it = { li: h('li', null, parts.details), ...parts, sig: '', row: null };
    parts.details.addEventListener('toggle', () => { if (parts.details.open) fill(it); });
    items.set(key, it);
    return it;
  }
  function fill(it) {
    const raw = it.body.querySelector('.ag-raw')?.open;
    replace(it.body, inside(it.row, { rows, checks, spans: [...spans.values()], brief }));
    if (raw) it.body.querySelector('.ag-raw').open = true;
  }

  function place(it, r, until = Infinity) {
    const shown = until === Infinity ? r.ms : Math.max(0, Math.min(r.ms, until - r.at));
    it.bar.style.left = `${Math.min(99.3, (r.at / total) * 100)}%`;
    it.bar.style.width = until < r.at ? '0' : `${Math.max(0.7, Math.min(100 - Math.min(99.3, (r.at / total) * 100), (shown / total) * 100))}%`;
    it.li.classList.toggle('ag-later', until < r.at);
  }

  let axisDrawn = '';
  function drawAxis() {
    const step = tick(total);
    const marks = [];
    for (let t = 0; t <= total; t += step) marks.push(t);
    const sig = `${step}/${Math.round((total / step) * 50)}`;
    if (sig === axisDrawn) return;
    axisDrawn = sig;
    el.style.setProperty('--tick', `${(step / total) * 100}%`);
    replace(axis.children[2], marks.map(t => {
      const left = (t / total) * 100;
      const mark = h('span', { class: left > 90 ? 'ag-mark end' : 'ag-mark' }, t ? (t >= 1000 ? `${t / 1000} s` : `${t} ms`) : '0');
      mark.style.left = `${left}%`;
      return mark;
    }));
  }

  // A span still open has lasted since it was heard of, and at least as long as anything that ran inside it.
  const sofar = s => Math.max(0, performance.now() - s.seen, ...[...spans.values()].filter(c => c.parent === s.id && !c.open).map(c => c.at + c.ms - s.at));

  /** Changes the rows without dropping the keyboard: it stays on its element, else on its step, else on the row the step joined. */
  function keepingFocus(change) {
    const active = list.contains(document.activeElement) ? document.activeElement : null;
    const held = active && [...items.values()].find(it => it.li.contains(active));
    const was = held?.row;
    change();
    if (!held || document.activeElement === active) return;
    if (active.isConnected) { active.focus({ preventScroll: true }); return; }
    const spanIds = new Set(was.spans.map(s => s.id));
    const stepNumbers = new Set(was.steps.map(s => s.n));
    const joined = () => rows.find(r => r.spans.some(s => spanIds.has(s.id))) || rows.find(r => r.steps.some(s => stepNumbers.has(s.n)));
    const now = held.li.isConnected ? held : items.get(joined()?.key);
    now?.details.firstChild.focus({ preventScroll: true });
  }

  const draw = () => keepingFocus(redraw);
  function redraw() {
    const all = [...spans.values()].map(s => (s.open ? { ...s, ms: sofar(s) } : s));
    rows = all.length ? rowsFromSpans(all, steps) : rowsFromSteps(steps);
    total = Math.max(1, ...rows.map(r => r.at + r.ms));
    drawAxis();
    const wanted = new Set(rows.map(r => r.key));
    for (const [key, it] of items) if (!wanted.has(key)) { it.li.remove(); items.delete(key); }
    rows.forEach((r, i) => {
      const it = items.get(r.key) || item(r.key);
      it.row = r;
      const sig = [i, r.title, r.note, r.bad, r.bar, r.depth, r.open, r.gate].join('|');
      if (sig !== it.sig) {
        it.sig = sig;
        it.li.className = ['ag-row', `d${Math.min(3, r.depth)}`, `is-${r.kind}`, r.gate ? 'gate' : '', r.bad ? 'bad' : '', r.open ? 'running' : ''].filter(Boolean).join(' ');
        it.n.textContent = String(i + 1);
        // What went wrong is said in words, not only in red: a title that does not say it gets the word after it.
        const unsaid = r.bad && !/(refused|struck|failed|unavailable)/.test(r.title);
        replace(it.title, r.bad ? h('span', { class: 'ag-cross', 'aria-hidden': 'true' }, '✕ ') : null, r.title, unsaid ? h('span', { class: 'ag-failed' }, ` ${r.bad}`) : null);
        it.note.textContent = r.note;
        it.bar.className = `ag-bar k-${r.bar}`;
        if (it.details.open) fill(it);
      }
      it.took.nodeValue = r.kind === 'switch' ? '' : seconds(r.ms);
      const parent = rows.slice(0, i).findLast(x => x.depth < r.depth);
      it.where.textContent = `${parent ? `, inside ${parent.title}` : ''}, from ${r.at < 1 ? 'the start' : seconds(r.at)}`;
      place(it, r);
      if (list.children[i] !== it.li) list.insertBefore(it.li, list.children[i] || null);
    });
    const running = all.some(s => s.open);
    if (running && !ticker) ticker = setInterval(() => { if (!el.isConnected) { clearInterval(ticker); ticker = null; return; } draw(); }, 250);
    if (!running && ticker) { clearInterval(ticker); ticker = null; }
  }

  /* Replay: the same rows, filled in again one step after another. Nothing moves in the page but the bars, and the
     keyboard stays where it was. */
  const interrupt = event => {
    // A press that works the button is left to the button: stopped here, it would at once start again.
    const press = event.type === 'pointerup' || event.key === 'Enter' || event.key === ' ';
    if (event.target !== replay || !press) stop();
  };
  function play() {
    const pace = pacing(rows, total);
    const show = t => {
      el.style.setProperty('--now', `${(t / total) * 100}%`);
      for (const it of items.values()) place(it, it.row, t);
    };
    let from = null; // the first frame's time, so that a replay in a tab not yet looked at waits for the reader
    const frame = now => {
      from ??= now;
      const part = (now - from) / pace.ms;
      if (part >= 1 || !el.isConnected) return stop();
      show(pace.at(part));
      replaying = requestAnimationFrame(frame);
    };
    replay.textContent = 'Stop';
    replay.setAttribute('aria-label', 'Stop the replay');
    el.classList.add('replaying');
    for (const type of ENDS_REPLAY) window.addEventListener(type, interrupt, true);
    show(pace.at(0)); // at once, so that the finished picture is not seen first
    replaying = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(replaying);
    replaying = null;
    for (const type of ENDS_REPLAY) window.removeEventListener(type, interrupt, true);
    el.classList.remove('replaying');
    replay.textContent = 'Replay';
    replay.removeAttribute('aria-label');
    for (const it of items.values()) place(it, it.row);
  }

  /* While it happens */
  let waiting;
  const still = () => { clearInterval(waiting); pending.textContent = ''; };

  return {
    el,
    replay,
    /** Plays once, unprompted, where the button is offered: not for a reader who asked for less motion. */
    autoplay() { if (!replay.hidden && !replaying) play(); },
    span(s) {
      const had = spans.get(s.id);
      spans.set(s.id, s.open ? { ...s, seen: performance.now() } : s);
      if (s.open && had && !had.open) spans.set(s.id, had);
      draw();
    },
    step(s) { still(); steps.push(s); draw(); },
    doing(text) {
      const line = `${text}…`;
      if (pending.firstChild?.nodeValue === line) return; // the same wait: keep counting
      still();
      // A slow model can be silent for half a minute. The seconds show the page has not hung; a screen reader is not
      // told each one.
      const count = h('span', { 'aria-hidden': 'true' });
      pending.append(line, count);
      const since = Date.now();
      waiting = setInterval(() => {
        const s = Math.round((Date.now() - since) / 1000);
        if (s >= 4) count.textContent = ` ${s} s`;
        if (!pending.isConnected) clearInterval(waiting);
      }, 1000);
    },
    /** The whole run, or what there was of it. */
    finish(run = {}) {
      still();
      if (run.spans?.length) { spans.clear(); for (const s of run.spans) spans.set(s.id, s); }
      else for (const [id, s] of spans) if (s.open) spans.set(id, { ...s, open: false, ms: sofar(s) });
      if (run.steps) steps = [...run.steps];
      checks = run.checks || checks;
      brief = run.brief || brief;
      keepingFocus(() => {
        redraw();
        for (const it of items.values()) if (it.details.open) fill(it);
      });
      replay.hidden = !rows.length || reducedMotion();
      return { rows: rows.length, spans: spans.size, total: spans.size ? Math.max(...[...spans.values()].map(s => s.at + s.ms)) : total, live };
    },
  };
}

/* Every span, flat: the trace as Sentry has it. */
const SPAN_KIND = { 'gen_ai.chat': 'model', 'gen_ai.decide': 'model', 'gen_ai.execute_tool': 'tool', 'gen_ai.invoke_agent': 'agent', 'fault_line.verify': 'check', 'fault_line.wait': 'wait' };
const spanKind = s => (s.ok ? SPAN_KIND[s.op] || 'other' : 'bad');
// The attributes worth reading without opening the span, under the names Sentry files them by.
const AT_A_GLANCE = ['claims_total', 'claims_with_evidence', 'claims_unsupported', 'claims_shown', 'claims_partly_shown', 'claims_not_shown', 'gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens', 'error.type'];
const glance = s => AT_A_GLANCE.filter(k => s.attributes[k] !== undefined && (s.op !== 'gen_ai.invoke_agent' || k.startsWith('claims_')))
  .map(k => `${k.replace('gen_ai.usage.', '')} ${typeof s.attributes[k] === 'number' ? num(s.attributes[k]) : s.attributes[k]}`).join(', ');

export function spanTree(spans) {
  const body = h('div', null);
  const el = h('details', { class: 'ag-spans' }, h('summary', null, `All ${spans.length} spans, as sent to Sentry`), body);
  let drawn = false;
  el.addEventListener('toggle', () => {
    if (!el.open || drawn) return;
    drawn = true;
    const byId = new Map(spans.map(s => [s.id, s]));
    const depth = s => { let n = 0; for (let p = byId.get(s.parent); p && n < 6; p = byId.get(p.parent)) n++; return n; };
    const total = Math.max(1, ...spans.map(s => s.at + s.ms));
    const track = s => {
      const bar = h('i', { class: `ag-bar k-${spanKind(s)}` });
      bar.style.left = `${Math.min(99.4, (s.at / total) * 100)}%`;
      bar.style.width = `${Math.max(0.6, Math.min(100, (s.ms / total) * 100))}%`;
      return h('span', { class: 'ag-track', 'aria-hidden': 'true' }, bar);
    };
    replace(body,
      h('p', { class: 'muted' }, `In the order they started, on one clock of ${seconds(total)}. Open a span to read its attributes; long values are cut here. These are the values as sent: Sentry’s scrubbing can blank or drop some of them when it stores them.`),
      h('ol', null, spans.map(s => {
        const head = [h('code', null, s.op), h('span', null, s.name), h('span', { class: 'ag-ms' }, seconds(s.ms)), s.ok ? null : h('span', { class: 'ag-failed' }, 'error'), glance(s) ? h('span', { class: 'ag-glance' }, glance(s)) : null, track(s)];
        // A long value scrolls in its own box; how long it is shows only once the span is open.
        const reach = e => { if (e.currentTarget.open) e.currentTarget.querySelectorAll('dd').forEach(keyboardScroll); };
        return h('li', { class: `ag-depth-${depth(s)}` }, Object.keys(s.attributes).length
          ? h('details', { ontoggle: reach }, h('summary', null, head), attributeList(s))
          : h('p', null, head));
      })));
  });
  return el;
}

/** The few counted lines about a trace, for above or below the waterfall. */
export const readingList = spans => h('ul', { class: 'ag-reading', 'aria-label': 'What this trace shows' }, reading(spans).map(line => h('li', null, line)));
