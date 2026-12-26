// The agent page: saved runs (no quota, no sign-in), called examples on the page, and live runs on a public repository.
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/public-sans';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import './agent.css';
import './doubts.css';
import { h, replace, plural, reducedMotion, num, focusOn, say, skipLink } from './dom.js';
import { scanRepo, ApiError } from './api.js';
import { readRun } from './stream.js';
import { runHead, traceCard, checksView, noteView, earlyView, layout, goTo, isWide, longDate, removedLabel } from './agent-view.js';
import { project } from './projects.js';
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

/* A finished run on the stage */

/** follow: what noteView takes. card: the steps already on screen, for a run that has just finished. -> its heading */
function show(run, { note = null, follow = null, spans = run.spans, card = traceCard(run, spans) } = {}) {
  const view = noteView(run, { follow, spans });
  const checks = checksView(run, view);
  const head = runHead(run, [
    ['The note', () => goTo(view.title)],
    [removedLabel(run), () => goTo(checks.querySelector('h4'))],
    [`How it worked: ${plural(card.steps, 'step')}${card.traced ? ', traced in Sentry' : ''}`, card.open],
  ], note);
  layout(stage, head, view.el, checks, card.el);
  steps = card;
  return head.querySelector('h2');
}
let steps = null; // of the run on the stage

/* Saved runs */

const getJson = async url => { const res = await fetch(url); if (!res.ok) throw new ApiError('network', 'Could not load that.'); return res.json(); };

function current(slug) {
  for (const b of chips.querySelectorAll('button')) {
    if (b.dataset.slug === slug) b.setAttribute('aria-current', 'true'); // an empty value would mean "not current"
    else b.removeAttribute('aria-current');
  }
}

let shown = null; // the saved run on the stage
async function openSaved(slug, { scroll = false, spans = 0 } = {}) {
  if (!/^[a-z0-9-]+$/.test(slug) || running) return;
  const mine = ++turn;
  const opener = document.activeElement;
  current(slug);
  shown = slug;
  let run; let trace;
  try {
    [run, trace] = await Promise.all([getJson(`/agent-runs/${slug}.json`), spans ? getJson(`/agent-runs/${slug}.trace.json`).catch(() => null) : null]);
  } catch { if (mine === turn) { shown = null; replace(stage, h('p', { class: 'form-error', role: 'alert' }, 'That example could not be loaded. Check your connection and try again.')); } return; }
  if (mine !== turn) return;
  const recorded = new Map((run.follows || []).map(f => [f.follow, f]));
  const title = show(run, {
    spans: trace,
    note: `Written on ${longDate(run.startedAt)}.`,
    follow: { ids: [...recorded.keys()], saved: recorded },
  });
  // Chosen by hand: take the keyboard to the run, which also says which one this is, unless it has moved on since.
  if (scroll && [opener, document.body].includes(document.activeElement)) goTo(title);
}

let index = [];
const found = document.getElementById('found').dataset.slug; // the run the first screen quotes: the one to open first
async function savedRuns() {
  try {
    index = await getJson('/agent-runs/index.json');
    index.sort((a, b) => (b.slug === found) - (a.slug === found)); // the one that opens stands first
  } catch { replace(stage, h('p', { class: 'muted' }, 'No examples are available. You can still try a project of your own below.')); return; }
  replace(chips, index.map(r => {
    const { name, what } = project(r.repo);
    return h('li', null, h('button', { type: 'button', class: 'ag-pick', dataset: { slug: r.slug }, onClick: () => {
      if (running) return;
      if (location.hash !== `#${r.slug}`) history.pushState({ example: true }, '', `#${r.slug}`); // so that Back returns to the example before
      openSaved(r.slug, { scroll: true, spans: r.spans });
    } },
      h('strong', null, name), what ? [' ', h('span', null, what)] : null));
  }));
  const asked = location.hash.slice(1);
  const first = index.find(r => r.slug === asked) || index.find(r => r.slug === found) || index[0];
  openSaved(first.slug, { spans: first.spans });
}
// The main button: to the example on the stage, or back to the first one after a run of the visitor's own.
document.getElementById('see').addEventListener('click', event => {
  const first = index.find(r => r.slug === found) || index[0];
  const title = stage.querySelector('h2');
  if (!first && !title) return; // nothing loaded yet: the link itself goes to where it will stand
  event.preventDefault();
  if (title && (shown || running)) goTo(title);
  else openSaved(first.slug, { scroll: true, spans: first.spans });
});
document.getElementById('to-steps').addEventListener('click', event => { if (steps) { event.preventDefault(); steps.open(); } });
// Back and Forward between examples, where the browser puts the page where it was, or an address typed in an open tab.
// Without a name in the address it is the first example, unless a run of the visitor's own stands there: that one stays.
window.addEventListener('hashchange', () => {
  const slug = location.hash.slice(1);
  const r = slug ? index.find(x => x.slug === slug) : shown && index.find(x => x.slug === found);
  if (r && r.slug !== shown) openSaved(r.slug, { scroll: Boolean(slug) && !history.state?.example, spans: r.spans });
});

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

/**
 * One live request: a ticket, the proof of work, the POST inside a browser span, and the lines that come back.
 * trace: a trace view that the run is drawn into as it happens. early: takes what is found before the agent has written anything.
 */
async function request(payload, attributes, trace, early = () => {}) {
  const setup = await getJson('/api/agent');
  if (setup.blocked) throw new ApiError('region', 'Live runs are not offered in the EU, UK or Switzerland: Google’s free tier does not allow it there.');
  if (!setup.available) throw new ApiError('off', 'The agent is not set up on this copy of the site.');
  trace.doing('Checking the browser');
  const solution = await solve(setup.ticket, setup.difficulty);
  return traced(attributes, async headers => {
    const res = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ ...payload, ticket: setup.ticket, solution }) });
    if (!res.ok || !res.body) { const body = await res.json().catch(() => null); throw new ApiError(body?.code || 'server', body?.message || `The site answered ${res.status}.`); }
    return readRun(res, message => {
      if (message.type === 'progress' || message.type === 'doing') trace.doing(message.message);
      else if (message.type === 'step') trace.step(message.step);
      else if (message.type === 'span') trace.span(message.span);
      else if (message.type === 'early') early(message);
    });
  });
}

const reachable = e => (e instanceof ApiError ? e : new ApiError('network', 'Could not reach the agent. Check your connection and try again.'));
const CACHED = 'Someone asked this exact question a moment ago, so this is that run.';

/** A follow-up on a live note: the same conversation, with a trace of its own. */
const followLive = run => async (id, trace) => {
  if (running) throw new ApiError('busy', 'The AI is already working.');
  busy(true);
  try {
    const answer = await request({ follow: id, token: run.followToken }, { 'fault_line.repo': run.repo, 'fault_line.follow_up': id }, trace);
    return { run: answer, note: answer.cached ? CACHED : null };
  } catch (e) { throw reachable(e); } finally { busy(false); }
};

async function investigate(repo, person) {
  if (running) return;
  busy(true);
  const mine = ++turn;
  current(null);
  shown = null;
  steps = null;
  errorLine.textContent = '';
  const card = traceCard(null);
  const pending = h('h2', null, `Writing the note for ${person.label} of ${project(repo).name}`);
  const facts = h('p', { class: 'ag-run-facts' }, 'This usually takes under a minute.');
  const status = h('section', { class: 'ag-waiting' },
    h('p', null, 'The AI is reading what they wrote, one step after another. Its note appears here once it has been checked: a program looks up every quote in the project’s history, and a second reading asks whether each quote shows its point.'));
  layout(stage, h('header', { class: 'ag-run-head' }, pending, facts), status, card.el);
  let found = null;
  goTo(pending); // the button that was pressed is now disabled, which would leave the keyboard nowhere
  try {
    const run = await request({ repo, person: person.id }, { 'fault_line.repo': repo, 'fault_line.person': person.label }, card.main, early => {
      if (mine !== turn) return;
      found = earlyView(early);
      status.append(found);
      say('One thing to ask was found already. The note is still being written.');
    });
    if (mine !== turn) return;
    card.finish(run);
    // Where the keyboard was on a step, it stays there; otherwise it goes to the finished note.
    const inTrace = card.el.contains(document.activeElement) && document.activeElement;
    const elsewhere = document.activeElement === input;
    const title = show(run, { card, note: run.cached ? CACHED : null, follow: run.followToken ? { ids: Object.keys(FOLLOW_UPS), ask: followLive(run) } : null });
    if (inTrace) { inTrace.focus({ preventScroll: true }); inTrace.scrollIntoView({ block: 'nearest' }); } // the note now stands above it
    else if (!elsewhere) goTo(title);
    say(`The note for ${run.person} of ${run.repo} is ready.`);
  } catch (e) {
    card.finish(null);
    // Refused before the first step, there is no trace to show.
    const began = card.main.el.querySelector('.ag-row');
    if (!began) card.el.remove();
    const message = reachable(e).message;
    pending.textContent = began ? 'The AI did not finish' : 'The AI did not start';
    facts.textContent = began ? 'The steps it took are below.' : 'No step was taken.';
    replace(status, h('p', { role: 'alert' }, message), /real examples?/i.test(message) ? null : h('p', { class: 'muted' }, 'The real examples above work without it.'), found);
    status.classList.add('failed');
    focusOn(pending);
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
/** Says what is wrong right under the box, where the small projects to try stand too. named: it is the name that is wrong. */
function refuse(message, named = true) {
  errorLine.textContent = message;
  errorLine.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  if (named) input.setAttribute('aria-invalid', 'true');
}
findForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (scanning) return;
  errorLine.textContent = '';
  const ref = parseRepo(input.value);
  if (!ref) {
    input.focus();
    refuse(input.value.trim() ? `“${input.value.trim().slice(0, 60)}” is not the address of a project on GitHub. It looks like this: pallets/markupsafe. Or press one of the two below.` : 'Type the address of a public project on GitHub. It looks like this: pallets/markupsafe. Or press one of the two below.');
    return;
  }
  input.removeAttribute('aria-invalid');
  const repo = `${ref.owner}/${ref.repo}`;
  const button = findForm.querySelector('button');
  // Not `disabled`: that would drop the keyboard's place while the repository is read.
  scanning = true;
  button.setAttribute('aria-disabled', 'true');
  const opener = document.activeElement;
  const asked = input.value;
  const status = h('p', { class: 'muted', role: 'status' }, 'Reading the project’s history…');
  replace(peopleBox, status);
  try {
    const result = await scanRepo(repo, { onProgress: p => { status.textContent = `${p.message}…`; } });
    const list = holders(result);
    if (!list.length) {
      const none = `In ${repo}, nobody is the only one who knows a file, so there is nothing to hand over. Try another project.`;
      replace(peopleBox, h('p', null, none));
      say(none);
      return;
    }
    const intro = h('h3', null, 'Whose leaving would hurt most?');
    replace(peopleBox,
      intro,
      h('p', null, `In ${repo}, each of these people is the only one who knows at least one file, by its history. Most files first. People get a number, not a name.`),
      h('ul', null, list.map(p => h('li', null,
        h('span', null, h('strong', null, p.label), p.inactive ? h('em', null, ' no longer active') : null),
        h('span', { class: 'muted' }, `${plural(p.files, 'file')} only they know, last change ${longDate(p.last)}`),
        h('button', { type: 'button', class: 'quiet', onClick: () => investigate(repo, p) }, 'Write their handover note', h('span', { class: 'sr' }, `, ${p.label}`))))),
      h('p', { class: 'muted' }, `${plural(result.files.length, 'file')} read.${result.stats.filesDropped ? ` This project is very large: ${num(result.stats.filesDropped)} of its least active files were left out.` : ''}`));
    say(`${plural(list.length, 'person', 'people')} found in ${repo}.`);
    if (running) busy(true); // a scan finished while the agent was still working
    // On to the list, unless the reader has gone elsewhere or started typing another name.
    else if ([opener, document.body].includes(document.activeElement) && input.value === asked) {
      focusOn(intro);
      peopleBox.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); // the focus is never left off screen
    }
  } catch (e) {
    replace(peopleBox);
    refuse(e instanceof ApiError ? e.message : 'Something went wrong while reading that project.', e?.code === 'not_found');
  } finally { scanning = false; button.removeAttribute('aria-disabled'); }
});

/** Say up front when live runs cannot work here, rather than after a scan and a click. */
async function liveState() {
  const closed = document.getElementById('live-closed');
  let setup;
  try { setup = await getJson('/api/agent'); } catch { return; }
  if (setup.blocked || !setup.available) {
    closed.textContent = setup.blocked ? 'New notes are not offered in the EU, UK or Switzerland, because Google’s free model tier does not allow it there. The real examples above work everywhere.' : 'New notes are not set up on this copy of the site. The real examples above work.';
    closed.hidden = false;
    return;
  }
  // Two small repositories that finish quickly.
  const tries = document.getElementById('try');
  tries.append(h('ul', null, ['pallets/markupsafe', 'pallets/itsdangerous'].map(repo => h('li', null, h('button', { type: 'button', class: 'ag-pick', onClick: () => { input.value = repo; findForm.requestSubmit(); } },
    h('strong', null, repo), ' ', h('span', null, project(repo).what))))));
  tries.hidden = false;
}

// Folds that a wide screen has room for. In the page they are closed, so that a phone never draws them open first.
if (isWide()) for (const d of document.querySelectorAll('[data-wide-open]')) d.open = true;

skipLink();
savedRuns();
liveState();

// Sent here from a repository's handover plan ("#try=owner/name"): list its people straight away. No model is asked.
if (location.hash.startsWith('#try=') && parseRepo(location.hash.slice(5))) {
  input.value = location.hash.slice(5);
  findForm.requestSubmit();
  findForm.scrollIntoView();
}
