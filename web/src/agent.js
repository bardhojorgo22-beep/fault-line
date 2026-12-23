// The agent page: saved runs (no quota, no sign-in), and live runs on a public repository.
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/public-sans';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import './agent.css';
import './doubts.css';
import { h, replace, plural, reducedMotion, num, focusOn, say, skipLink } from './dom.js';
import { scanRepo, ApiError } from './api.js';
import { timeline, briefView, layout } from './agent-view.js';
import { traced } from './trace.js';
import { fileIndex } from '../../scan/repograph.js';
import { parseRepo } from '../../scan/repo-url.js';
import { FOLLOW_UPS } from '../../api/_lib/agent/questions.js';

const stage = document.getElementById('stage');
const chips = document.getElementById('runs');
const findForm = document.getElementById('find');
const input = document.getElementById('repo');
const errorLine = document.getElementById('live-error');
const peopleBox = document.getElementById('people');

let turn = 0; // bumps whenever the stage is taken over, so a late answer is dropped
let running = false;
/** While the agent works, nothing that would take its place can be pressed. */
function busy(on) {
  running = on;
  for (const b of [...chips.querySelectorAll('button'), ...peopleBox.querySelectorAll('button')]) b.disabled = on;
}

/* Saved runs */

const getJson = async url => { const res = await fetch(url); if (!res.ok) throw new ApiError('network', 'Could not load that.'); return res.json(); };

function current(slug) {
  for (const b of chips.querySelectorAll('button')) {
    if (b.dataset.slug === slug) b.setAttribute('aria-current', 'true'); // an empty value would mean "not current"
    else b.removeAttribute('aria-current');
  }
}

async function openSaved(slug, { scroll = false, spans = 0 } = {}) {
  if (!/^[a-z0-9-]+$/.test(slug) || running) return;
  const mine = ++turn;
  const opener = document.activeElement;
  current(slug);
  let run;
  try { run = await getJson(`/agent-runs/${slug}.json`); } catch { if (mine === turn) replace(stage, h('p', { class: 'form-error', role: 'alert' }, 'That saved run could not be loaded.')); return; }
  if (mine !== turn) return;
  const trace = timeline();
  const right = h('div', { class: 'ag-right' }, h('p', { class: 'muted' }, 'Replaying the run…'));
  layout(stage, trace.el, right);
  if (scroll) stage.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  // No replay for people who asked for less motion, or in a background tab, where timers are slowed to a crawl.
  const pause = reducedMotion() || document.hidden ? 0 : Math.min(160, 2200 / run.steps.length);
  for (const step of run.steps) {
    trace.add(step);
    if (pause) await new Promise(r => setTimeout(r, pause));
    if (mine !== turn) return;
  }
  trace.finish(run.ms);
  const recorded = new Map((run.follows || []).map(f => [f.follow, f]));
  const view = briefView(run, `A saved run, recorded ${run.startedAt.slice(0, 10)} with the live agent. Its steps replay faster than they happened.`, {
    spans: spans ? { url: `/agent-runs/${slug}.trace.json`, count: spans } : null,
    follow: { ids: [...recorded.keys()], ask: async id => ({ run: recorded.get(id), note: 'Recorded with the live agent, as the brief was.' }) },
  });
  replace(right, view);
  // Chosen by hand: take the keyboard to the brief, which also says which run this is, unless it has moved on since.
  if (scroll && [opener, document.body].includes(document.activeElement)) focusOn(view.querySelector('h2'));
}

async function savedRuns() {
  let index;
  try { index = await getJson('/agent-runs/index.json'); } catch { replace(stage, h('p', { class: 'muted' }, 'No saved runs are available. You can still run the agent below.')); return; }
  replace(chips, h('span', { class: 'chips-label' }, 'Saved runs:'),
    index.map(r => h('button', { type: 'button', class: 'chip', dataset: { slug: r.slug }, onClick: () => { history.replaceState(null, '', `#${r.slug}`); openSaved(r.slug, { scroll: true, spans: r.spans }); } }, r.repo)));
  const asked = location.hash.slice(1);
  const first = index.find(r => r.slug === asked) || index[0];
  openSaved(first.slug, { spans: first.spans });
}

/* Live runs */

const hex = buffer => new Uint8Array(buffer);
const zeroBits = bytes => { let n = 0; for (const b of bytes) { if (b === 0) { n += 8; continue; } return n + Math.clz32(b) - 24; } return n; };

/** The small proof of work the server asks for, so that scripted floods cost something. */
async function solve(ticket, difficulty) {
  const encoder = new TextEncoder();
  for (let start = 0; start < 2_000_000; start += 256) {
    const hashes = await Promise.all(Array.from({ length: 256 }, (_, i) => crypto.subtle.digest('SHA-256', encoder.encode(`${ticket}:${start + i}`))));
    const found = hashes.findIndex(x => zeroBits(hex(x)) >= difficulty);
    if (found >= 0) return String(start + found);
  }
  throw new ApiError('proof', 'The browser check could not be completed.');
}

async function lines(response, take) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) { if (buffer.slice(0, nl).trim()) take(JSON.parse(buffer.slice(0, nl))); buffer = buffer.slice(nl + 1); }
  }
  if (buffer.trim()) take(JSON.parse(buffer));
}

/** One live request: a ticket, the proof of work, the POST inside a browser span, and the lines that come back. */
async function request(payload, attributes, trace) {
  const setup = await getJson('/api/agent');
  if (setup.blocked) throw new ApiError('region', 'Live runs are not offered in the EU, UK or Switzerland: Google’s free tier does not allow it there.');
  if (!setup.available) throw new ApiError('off', 'The agent is not set up on this copy of the site.');
  trace.doing('Checking the browser');
  const solution = await solve(setup.ticket, setup.difficulty);
  let run = null; let failure = null;
  await traced(attributes, async headers => {
    const res = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ ...payload, ticket: setup.ticket, solution }) });
    if (!res.ok || !res.body) { const body = await res.json().catch(() => null); throw new ApiError(body?.code || 'server', body?.message || `The site answered ${res.status}.`); }
    await lines(res, message => {
      if (message.type === 'progress' || message.type === 'doing') trace.doing(message.message);
      else if (message.type === 'step') trace.add(message.step);
      else if (message.type === 'error') failure = new ApiError(message.code, `${message.message}${message.traceId ? ` (Sentry trace ${message.traceId})` : ''}`);
      else if (message.type === 'result') run = message.run;
    });
  });
  if (failure) throw failure;
  if (!run) throw new ApiError('server', 'The connection closed before the answer arrived.');
  if (run.cached) for (const step of run.steps) trace.add(step);
  trace.finish(run.ms);
  return run;
}

const reachable = e => (e instanceof ApiError ? e : new ApiError('network', 'Could not reach the agent. Check your connection and try again.'));
const CACHED = 'Someone asked this exact question a moment ago, so this is that run.';

/** A follow-up on a live brief: the same conversation, with its own small trace under the first one. */
const followLive = (run, under) => async id => {
  if (running) throw new ApiError('busy', 'The agent is already working.');
  busy(true);
  const trace = timeline('The follow-up', { key: false });
  under.append(trace.el);
  try {
    const answer = await request({ follow: id, token: run.followToken }, { 'fault_line.repo': run.repo, 'fault_line.follow_up': id }, trace);
    return { run: answer, note: answer.cached ? CACHED : null };
  } catch (e) { trace.finish(); throw reachable(e); } finally { busy(false); }
};

async function investigate(repo, person) {
  if (running) return;
  busy(true);
  const mine = ++turn;
  current(null);
  errorLine.textContent = '';
  const trace = timeline();
  const pending = h('h2', null, `${person.label} of ${repo}`);
  const right = h('div', { class: 'ag-right' }, pending, h('p', { class: 'muted' }, 'The brief appears here once it has passed the check. A run usually takes under a minute.'));
  layout(stage, trace.el, right);
  stage.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  focusOn(pending); // the button that was pressed is now disabled, which would leave the keyboard nowhere
  try {
    const run = await request({ repo, person: person.id }, { 'fault_line.repo': repo, 'fault_line.person': person.label }, trace);
    if (mine !== turn) return;
    const view = briefView(run, run.cached ? CACHED : null, { follow: run.followToken ? { ids: Object.keys(FOLLOW_UPS), ask: followLive(run, trace.el) } : null });
    replace(right, view);
    focusOn(view.querySelector('h2')); // the brief is ready: say so to a screen reader
  } catch (e) {
    trace.finish();
    const failed = h('h2', null, 'The run did not finish');
    replace(right, failed, h('p', { role: 'alert' }, reachable(e).message), h('p', { class: 'muted' }, 'The saved runs above work without the model.'));
    focusOn(failed);
  } finally {
    busy(false);
  }
}

/** Who holds files alone, most first: the same rule the agent uses. */
function holders(result) {
  const { authors } = fileIndex(result);
  const sole = new Map();
  for (const list of authors) if (list.length === 1) sole.set(list[0].p, (sole.get(list[0].p) || 0) + 1);
  return [...sole].map(([i, files]) => ({ ...result.people[i], files })).sort((a, b) => b.files - a.files).slice(0, 8);
}

let scanning = false;
findForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (scanning) return;
  errorLine.textContent = '';
  const ref = parseRepo(input.value);
  if (!ref) { errorLine.textContent = 'Enter a public GitHub repository as owner/name, or paste its github.com address.'; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  input.removeAttribute('aria-invalid');
  const repo = `${ref.owner}/${ref.repo}`;
  const button = findForm.querySelector('button');
  // Not `disabled`: that would drop the keyboard's place while the repository is read.
  scanning = true;
  button.setAttribute('aria-disabled', 'true');
  const opener = document.activeElement;
  const asked = input.value;
  const status = h('p', { class: 'muted', role: 'status' }, 'Reading the repository’s history…');
  replace(peopleBox, status);
  try {
    const result = await scanRepo(repo, { onProgress: p => { status.textContent = `${p.message}…`; } });
    const list = holders(result);
    if (!list.length) {
      const none = `Nobody is the only author of any file in ${repo}, so there is nothing to hand over. Try another repository.`;
      replace(peopleBox, h('p', null, none));
      say(none);
      return;
    }
    const intro = h('p', null, `Who might leave ${repo}? These people are the only author of at least one file.`);
    replace(peopleBox,
      intro,
      h('ul', null, list.map(p => h('li', null,
        h('span', null, h('strong', null, p.label), p.inactive ? h('em', null, ' inactive') : null),
        h('span', { class: 'muted' }, `${plural(p.files, 'file')} only they wrote, last commit ${p.last}`),
        h('button', { type: 'button', class: 'quiet', 'aria-label': `Investigate ${p.label}`, onClick: () => investigate(repo, p) }, 'Investigate')))),
      h('p', { class: 'muted' }, `${plural(result.files.length, 'file')} analysed.${result.stats.filesDropped ? ` This repository is very large: ${num(result.stats.filesDropped)} of its least active files were left out.` : ''}`));
    say(`${plural(list.length, 'person', 'people')} found in ${repo}.`);
    if (running) busy(true); // a scan finished while the agent was still working
    // On to the list, unless the reader has gone elsewhere or started typing another name.
    else if ([opener, document.body].includes(document.activeElement) && input.value === asked) {
      focusOn(intro);
      peopleBox.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); // the focus is never left off screen
    }
  } catch (e) {
    replace(peopleBox);
    errorLine.textContent = e instanceof ApiError ? e.message : 'Something went wrong while reading that repository.';
  } finally { scanning = false; button.removeAttribute('aria-disabled'); }
});

/** Say up front when live runs cannot work here, rather than after a scan and a click. */
async function liveState() {
  const closed = document.getElementById('live-closed');
  let setup;
  try { setup = await getJson('/api/agent'); } catch { return; }
  if (setup.blocked || !setup.available) {
    closed.textContent = setup.blocked ? 'Live runs are not offered in the EU, UK or Switzerland, because Google’s free model tier does not allow it there. The saved runs above are real runs and work everywhere.' : 'Live runs are not set up on this copy of the site. The saved runs above work.';
    closed.hidden = false;
    return;
  }
  // Two small repositories that finish quickly.
  const tries = document.getElementById('try');
  tries.append(...['pallets/markupsafe', 'pallets/itsdangerous'].map(repo => h('button', { type: 'button', class: 'chip', onClick: () => { input.value = repo; findForm.requestSubmit(); } }, repo)));
  tries.hidden = false;
}

skipLink();
savedRuns();
liveState();
