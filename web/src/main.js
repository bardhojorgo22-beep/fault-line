import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/public-sans';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { h, replace, num, plural, reducedMotion, say, skipLink } from './dom.js';
import { loadExampleIndex, loadExample, scanRepo, me, myRepos, signOut } from './api.js';
import { repoDataset } from './data/repo.js';
import { demoDataset } from './data/demo.js';
import { MapView } from './treemap.js';
import { yearsSection } from './years.js';
import { parseRepo } from '../../scan/repo-url.js';

const SOURCE = 'https://github.com/bardhojorgo22-beep/fault-line';
const COLORS = {
  sole: '#e39b12', gone: '#7a4fd0', shared: '#aecbcf', none: '#dde4e3', done: '#dde4e3',
  stalled: '#15212b', slowed: '#e0523a', sheet: '#ffffff', ink: '#15212b', ink2: '#4c5a66',
};
const EXAMPLE_ORDER = ['flask', 'requests', 'tornado', 'express', 'click'];
const FOLDERS_SHOWN = 8;

const stage = document.getElementById('stage');
const chips = document.getElementById('chips');
const form = document.getElementById('scan-form');
const input = document.getElementById('scan-input');
const formError = document.getElementById('scan-error');
const tip = h('div', { class: 'tip', role: 'status', hidden: true });
const inspector = h('aside', { class: 'inspector', hidden: true, 'aria-label': 'About this file' });
document.body.append(tip, inspector);
let opener = null; // where the keyboard was when the file panel was opened

/** The panel is last in the page, so closing it has to hand the keyboard back, or the next Tab leaves the page. */
function closeInspector() {
  if (inspector.hidden) return;
  const inside = inspector.contains(document.activeElement);
  inspector.hidden = true;
  if (inside && opener?.isConnected) opener.focus({ preventScroll: true });
}

let examples = [];
let cleanup = () => {};
let turn = 0; // bumps on every navigation, so late answers are dropped
let scanAbort = null;
const scans = new Map(); // "owner/name|names" -> scan result, in this tab's memory only
let account = { available: false }; // signing in: { available, signedIn, login, installUrl }
const accountReady = me().then(answer => { account = answer; drawAccount(); });

function setCurrent(hash) {
  for (const a of chips.querySelectorAll('a')) {
    if (a.getAttribute('href') === hash) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

function drawChips() {
  const items = EXAMPLE_ORDER.map(slug => examples.find(e => e.slug === slug)).filter(Boolean);
  replace(chips,
    h('span', { class: 'chips-label' }, 'Or open a saved example'),
    items.map(e => h('a', { class: 'chip', href: `#/example/${e.slug}` }, e.repo)),
    h('a', { class: 'chip chip-demo', href: '#/demo' }, 'A demo company'));
}

/* ---------- signing in ---------- */

const signInLink = (text = 'Sign in with GitHub', cls = null) => h('a', { class: cls, href: '/api/auth/login' }, text);

function drawAccount() {
  const header = document.getElementById('account');
  const hint = document.getElementById('account-hint');
  if (!account.available) { replace(header); replace(hint); return; }
  if (!account.signedIn) {
    replace(header, signInLink());
    replace(hint, 'Private repository? ', signInLink(), ' and choose which ones Fault Line may read.');
    return;
  }
  replace(header, h('a', { href: '#/yours' }, 'Your repositories'), h('button', { type: 'button', class: 'quiet', onclick: signOutNow }, 'Sign out', h('span', { class: 'wide' }, ` ${account.login}`)));
  replace(hint, 'Signed in. ', h('a', { href: '#/yours' }, 'Pick one of your repositories'), ', or type any name.');
}

async function signOutNow() {
  try { await signOut(); } catch (e) { notice('Could not sign out', e.message, h('button', { type: 'button', class: 'primary', onclick: signOutNow }, 'Try again')); return; }
  location.replace('/'); // a fresh page: nothing from a private scan stays in memory
}

function expired() {
  account = { ...account, signedIn: false };
  scans.clear();
  drawAccount();
  notice('Your sign-in has ended', 'Sign in again to carry on.', signInLink('Sign in with GitHub', 'chip'), h('a', { class: 'chip', href: '#/example/flask' }, 'Open an example instead'));
}

async function openYours() {
  const mine = ++turn;
  setCurrent('');
  scanAbort?.abort();
  notice('Your repositories', 'Asking GitHub for the repositories Fault Line may read.');
  await accountReady;
  if (mine !== turn) return;
  if (!account.signedIn) {
    notice('Sign in to see your repositories', account.available ? 'Then choose which ones Fault Line may read.' : 'Signing in is not set up on this copy of the site.',
      account.available ? signInLink('Sign in with GitHub', 'chip') : null, h('a', { class: 'chip', href: '#/example/flask' }, 'Open an example instead'));
    return;
  }
  try {
    const { repos, truncated } = await myRepos();
    if (mine === turn) drawYours(repos, truncated);
  } catch (e) {
    if (mine !== turn) return;
    if (e.code === 'signin') expired(); else notice('Could not list your repositories', e.message, h('button', { type: 'button', class: 'primary', onclick: openYours }, 'Try again'));
  }
}

function drawYours(repos, truncated) {
  cleanup(); cleanup = () => {};
  document.title = 'Your repositories · Fault Line';
  const choose = (text, cls) => h('a', { class: cls, href: account.installUrl }, text);
  const list = h('ul', { class: 'repos' });
  const fill = needle => replace(list, repos.filter(r => r.name.toLowerCase().includes(needle)).map(r =>
    h('li', null, h('a', { href: `#/repo/${r.name}` }, h('span', { class: 'mono' }, r.name), h('span', { class: 'tag' }, r.private ? 'private' : 'public')))));
  fill('');
  replace(stage, h('div', { class: 'yours' },
    h('h2', null, 'Your repositories'),
    repos.length
      ? [
        h('p', null, 'These are the ones you have let Fault Line read. A scan reads a repository’s history and source code into the server’s memory and does not store them.'),
        repos.length > 8 ? h('input', { type: 'search', 'aria-label': 'Filter your repositories', placeholder: 'Filter', oninput: e => fill(e.target.value.trim().toLowerCase()) }) : null,
        list,
        truncated ? h('p', { class: 'muted' }, 'Only the first 500 are listed. Type a name above to scan any other.') : null,
        h('p', null, choose('Choose repositories on GitHub')),
      ]
      : [
        h('p', null, 'Fault Line can’t read any of your repositories yet. Choose which ones it may read; it gets read access to their contents and nothing else.'),
        h('div', { class: 'notice-actions' }, choose('Choose repositories on GitHub', 'chip')),
      ]));
}

/** The one floating tooltip. showTip(null) hides it. */
function showTip(content, x, y) {
  if (!content) { tip.hidden = true; return; }
  replace(tip, content);
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(x + 14, window.innerWidth - r.width - 8))}px`;
  tip.style.top = `${y + 18 + r.height > window.innerHeight ? y - r.height - 12 : y + 18}px`;
}

/* ---------- loading, errors ---------- */

function notice(title, message, ...actions) {
  cleanup(); cleanup = () => {};
  document.title = 'Fault Line';
  replace(stage, h('div', { class: 'notice' }, h('h2', null, title), h('p', null, message), h('div', { class: 'notice-actions' }, actions)));
  say(`${title}. ${message}`);
}

function progress(repo) {
  cleanup(); cleanup = () => {};
  const list = h('ol', { class: 'steps' });
  const cancel = h('button', { class: 'quiet', type: 'button', onclick: () => { scanAbort?.abort(); location.hash = '#/example/flask'; } }, 'Cancel');
  replace(stage, h('div', { class: 'notice', 'aria-live': 'polite' }, h('h2', null, `Reading ${repo}`), h('p', null, 'This reads the whole commit history, so large projects take longer.'), list, cancel));
  const items = new Map();
  return ({ stage: name, message }) => {
    let li = items.get(name);
    if (!li) {
      for (const other of items.values()) other.className = 'done';
      li = h('li', { class: 'now' });
      items.set(name, li);
      list.append(li);
    }
    li.textContent = message;
  };
}

/* ---------- the dashboard ---------- */

function show(ds, { onNames = null, namesOn = false, base = '', who = null } = {}) {
  cleanup();
  const wanted = who && [`person:${who}`, who].find(k => ds.allPeople.some(p => p.key === k) || ds.people.some(p => p.key === k));
  const state = { key: wanted || ds.defaultKey(), mode: 'gone', plan: null, seen: false };
  const maps = [];
  const timers = [];
  let observer = null;
  const trend = yearsSection(ds.years, showTip);
  cleanup = () => { maps.forEach(m => m.destroy()); trend?.destroy(); timers.forEach(clearTimeout); observer?.disconnect(); tip.hidden = true; inspector.hidden = true; cleanup = () => {}; };

  const colorOf = id => COLORS[ds.overview(id)];
  const people = h('div', { class: 'people', role: 'group', 'aria-label': 'Who leaves?' });
  const lead = h('p', { class: 'story-lead' });
  const rest = h('p', { class: 'story-rest' });
  const story = h('div', { class: 'story', 'aria-live': 'polite' }, lead, rest);
  const numbers = h('dl', { class: 'numbers' });
  const planBox = h('section', { class: 'plan', 'aria-labelledby': 'plan-h' });
  const affectedBody = h('div');
  const affectedSummary = h('summary', null, 'List the affected files');
  const affected = h('details', { class: 'affected', ontoggle: () => affected.open && drawAffected() }, affectedSummary, affectedBody);

  const beforeCanvas = h('canvas', { role: 'img', 'aria-label': `Map of ${ds.title}, coloured by who holds each ${ds.words.item}` });
  const afterCanvas = h('canvas', { role: 'img', 'aria-label': 'The same map after the departure' });
  const afterTitle = h('h3');
  const modeGone = h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => setMode('gone') }, 'Without them');
  const modePlan = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => setMode('plan') }, 'After the handover');
  const replay = h('button', { class: 'quiet', type: 'button', onclick: () => playAfter(true) }, 'Play again');

  const counts = {};
  for (const g of ds.groups) for (const item of g.items) { const k = ds.overview(item.id); counts[k] = (counts[k] || 0) + 1; }
  const swatch = (color, label, count, extra = '') => h('li', null, h('span', { class: `swatch ${extra}`, style: `background:${color}` }), label, count !== undefined ? h('b', null, num(count)) : null);
  const afterLegend = h('ul', { class: 'legend' });

  const beforeBox = h('div', { class: 'mapbox' }, beforeCanvas);
  const afterBox = h('div', { class: 'mapbox' }, afterCanvas);
  const view = h('div', { class: 'maps' },
    h('figure', null,
      h('div', { class: 'map-head' }, h('h3', null, 'Today')),
      beforeBox,
      h('ul', { class: 'legend' }, ds.legend.filter(([k]) => counts[k]).map(([k, label]) => swatch(COLORS[k], label, counts[k])))),
    h('figure', null,
      h('div', { class: 'map-head' }, afterTitle, h('div', { class: 'seg', role: 'group', 'aria-label': 'What to show' }, modeGone, modePlan), replay),
      afterBox,
      afterLegend));

  const namesToggle = onNames ? h('label', { class: 'names' },
    h('input', { type: 'checkbox', checked: namesOn, onchange: e => onNames(e.target.checked) }), ds.private ? 'Show names from commits' : 'Show names from public commits') : null;

  replace(stage,
    h('div', { class: 'title-row' },
      h('div', null, h('h2', null, ds.title), h('p', { class: 'subtitle' }, ds.subtitle)),
      namesToggle),
    ds.synthetic ? h('p', { class: 'banner' }, 'Everyone and everything in this example is invented.') : null,
    h('div', { class: 'who' }, h('p', { class: 'who-q' }, 'Who leaves?'), people),
    story,
    view,
    numbers,
    trend?.el,
    planBox,
    affected,
    h('section', { class: 'method' },
      h('h3', null, 'How much to trust this'),
      h('p', null, ds.kind === 'repo'
        ? 'This is an estimate from commit history. It can’t see who reviewed, read or talked about the code, and a moved file looks new. Authorship uses the degree-of-authorship model by Avelino and others.'
        : 'The demo runs the same engine as the Jira app on invented data. Its effects are a model, not a prediction.'),
      h('ul', null, ds.notes.map(n => h('li', null, n))),
      ds.kind === 'repo' ? h('p', null,
        h('a', { href: `${SOURCE}/blob/main/docs/VALIDATION.md`, rel: 'noreferrer', target: '_blank' }, 'How this was checked'),
        ', including where its truck factor differs from what developers reported.') : null,
      ds.example ? h('p', null, 'Source project licensed ', h('a', { href: ds.example.licenseUrl, rel: 'noreferrer', target: '_blank' }, ds.example.license), '. Only file paths and statistics are stored here, no code.') : null));

  /* maps */
  const hover = (tile, x, y, hit = false) => {
    if (!tile) return showTip(null);
    const d = ds.detail(tile.id, state.key);
    const effect = hit && state.mode === 'gone' && (d.state === 'stalled' || d.state === 'delayed') ? h('span', { class: 'tip-effect' }, `${d.state === 'stalled' ? ds.words.stalled : ds.words.delayed}. ${d.why}`) : null;
    showTip([h('strong', null, d.path), h('span', null, `${d.rows[0][0]}: ${d.rows[0][1].slice(0, 2).join('; ')}`), effect], x, y);
  };
  const before = new MapView(beforeCanvas, { colors: COLORS, onHover: hover, onPick: t => inspect(t.id) });
  const after = new MapView(afterCanvas, { colors: COLORS, onHover: (t, x, y) => hover(t, x, y, true), onPick: t => inspect(t.id) });
  maps.push(before, after);
  before.setGroups(ds.groups, colorOf);
  after.setGroups(ds.groups, colorOf);

  function inspect(id) {
    const d = ds.detail(id, state.key);
    const close = h('button', { class: 'quiet', type: 'button', onclick: closeInspector }, 'Close');
    if (!inspector.contains(document.activeElement)) opener = document.activeElement;
    replace(inspector,
      h('div', { class: 'inspector-head' }, h('h3', null, d.title), close),
      h('p', { class: 'path' }, d.path),
      d.why ? h('p', { class: `why ${d.state}` }, h('strong', null, d.state === 'stalled' ? `${ds.words.stalled}. ` : d.state === 'delayed' ? `${ds.words.delayed}. ` : 'Weakened. '), d.why) : null,
      d.chain && d.chain.length > 2 ? h('p', { class: 'chain' }, 'The path: ', d.chain.join(' ← ')) : null,
      h('dl', null, d.rows.map(([k, v]) => [h('dt', null, k), h('dd', null, v.map(line => h('div', null, line)))])),
      d.link ? h('p', null, h('a', { href: d.link, rel: 'noreferrer', target: '_blank' }, 'Open on GitHub')) : null);
    inspector.hidden = false;
    close.focus({ preventScroll: true });
  }

  /* after-map */
  function stepsNow() {
    return state.mode === 'plan' ? ds.hopsAfterPlan(state.key, state.plan) : ds.hops(state.key);
  }
  function playAfter(animate) {
    if (!state.key) return;
    const steps = stepsNow();
    after.play(steps, { animate: animate && !reducedMotion() });
    const n = { stalled: 0, delayed: 0 };
    for (const s of steps.values()) if (n[s.state] !== undefined) n[s.state]++;
    replace(afterLegend, swatch(COLORS.stalled, ds.words.stalled.toLowerCase(), n.stalled), swatch(COLORS.slowed, ds.words.delayed.toLowerCase(), n.delayed), swatch(COLORS.sole, 'not hit', undefined, 'faded'));
  }
  function setMode(mode) {
    if (mode === 'plan' && !state.plan?.assignments.length) return;
    state.mode = mode;
    modeGone.setAttribute('aria-pressed', String(mode === 'gone'));
    modePlan.setAttribute('aria-pressed', String(mode === 'plan'));
    afterTitle.textContent = mode === 'plan' ? 'After the handover' : `Without ${ds.nameFor(state.key)}`;
    playAfter(true);
  }

  /* people, story, numbers, plan */
  function drawPeople() {
    const rows = ds.sortRows();
    const max = Math.max(1, ...rows.map(r => (r.stalled ?? r.sole ?? 0) + (r.slowed ?? 0)));
    const extra = ds.allPeople.filter(p => !rows.some(r => r.key === p.key));
    // The row is drawn again after every choice; a keyboard user keeps their place in it.
    const hadFocus = people.contains(document.activeElement);
    replace(people,
      rows.map(r => {
        const meta = r.stalled === null
          ? `${plural(r.sole, ds.words.item)} alone`
          : `${num(r.stalled)} ${ds.words.stalled.toLowerCase()}, ${num(r.slowed)} ${ds.words.delayed.toLowerCase()}`;
        const total = (r.stalled ?? r.sole ?? 0) + (r.slowed ?? 0);
        return h('button', { type: 'button', class: 'person', 'aria-pressed': String(r.key === state.key), onclick: () => select(r.key) },
          h('span', { class: 'person-name' }, r.label, r.inactive ? [' ', h('em', null, 'inactive')] : null),
          h('span', { class: 'person-meta' }, meta),
          h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((100 * total) / max)}%` })));
      }),
      extra.length ? h('select', { class: 'someone', 'aria-label': 'Choose someone else', onchange: e => e.target.value && select(e.target.value) },
        h('option', { value: '' }, 'Someone else'),
        extra.map(p => h('option', { value: p.key, selected: p.key === state.key }, `${p.label}${p.inactive ? ' (inactive)' : ''}`))) : null);
    if (hadFocus) (people.querySelector('button[aria-pressed="true"]') || people.querySelector('select'))?.focus({ preventScroll: true });
  }

  function drawStory() {
    if (!state.key) { lead.textContent = 'No one holds anything here alone.'; rest.textContent = ''; return; }
    const s = ds.story(state.key);
    lead.textContent = s.lead;
    rest.textContent = s.rest;
    afterTitle.textContent = `Without ${ds.nameFor(state.key)}`;
  }

  function drawNumbers() {
    replace(numbers, ds.stats(state.key).map(s => h('div', null,
      h('dt', null, s.label),
      h('dd', { class: 'value' }, String(s.value), s.after !== undefined ? h('span', { class: 'to' }, ` → ${s.after}`) : null),
      h('dd', { class: 'help' }, s.help))));
  }

  function download() {
    const blob = new Blob([ds.markdown(state.plan)], { type: 'text/markdown' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `handover-${ds.key.replace(/[^\w.-]+/g, '-')}.md` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function drawPlan() {
    const plan = state.plan = ds.plan(state.key);
    modePlan.disabled = !plan.assignments.length;
    if (!plan.folders.length) {
      replace(planBox, h('h3', { id: 'plan-h' }, 'Handover plan'), h('p', null, plan.note || 'Nothing is held by this person alone, so there is nothing to hand over.'));
      return;
    }
    const impact = ds.impact(state.key, plan);
    const change = ([a, b]) => `${num(a)} → ${num(b)}`;
    replace(planBox,
      h('div', { class: 'plan-head' },
        h('h3', { id: 'plan-h' }, 'Handover plan'),
        h('button', { type: 'button', class: 'primary', onclick: download }, 'Download the plan')),
      h('p', { class: 'plan-intro' }, `${plural(plan.folders.length, ds.kind === 'demo' ? 'hand-over group' : 'folder')}${plan.totalFolders > plan.folders.length ? ` (the riskiest of ${num(plan.totalFolders)})` : ''}. These are suggestions to start from, not instructions.`),
      impact?.first ? h('p', { class: 'impact' }, 'Do the first ', num(impact.first.folders), ' folders and stalled files go from ', h('strong', null, `${num(impact.stalled[0])} to ${num(impact.first.stalled)}`), '.') : null,
      impact?.stalled ? h('p', { class: impact.first ? 'plan-intro' : 'impact' },
        ds.kind === 'repo' ? 'If every file in the plan gets a second person who knows it (the suggested successor, or a new owner where nobody fits): ' : 'If each suggested backup learns the listed items: ',
        `stalled ${change(impact.stalled)}, ${ds.words.delayed.toLowerCase()} ${change(impact.slowed)}.`) : null,
      folderList(plan));
  }

  function folderList(plan) {
    const box = h('div', { class: 'folders' }, plan.folders.slice(0, FOLDERS_SHOWN).map((f, i) => folderCard(f, i === 0)));
    const more = plan.folders.length - FOLDERS_SHOWN;
    if (more > 0) {
      const button = h('button', { type: 'button', class: 'quiet more', onclick: () => { button.remove(); box.append(...plan.folders.slice(FOLDERS_SHOWN).map(f => folderCard(f, false))); } }, `Show ${num(more)} more`);
      return h('div', null, box, button);
    }
    return box;
  }

  function folderCard(f, open) {
    const name = ds.kind === 'demo' ? f.folder : f.folder === '(root)' ? 'Repository root' : `${f.folder}/`;
    return h('details', { class: 'folder', open },
      h('summary', null,
        h('span', { class: `folder-name ${ds.kind === 'repo' ? 'mono' : ''}` }, name),
        h('span', { class: 'folder-count' }, plural(f.fileCount, ds.words.item)),
        h('span', { class: 'folder-to' }, !f.successor ? 'needs an owner' : f.successor.thin ? `needs an owner, closest is ${f.successor.label}` : `to ${f.successor.label}`)),
      h('div', { class: 'folder-body' },
        h('div', null,
          h('h4', null, `Why ${f.flagged.label} is flagged`),
          h('ul', null, f.flagged.why.map(w => h('li', null, w))),
          h('h4', null, !f.successor ? 'No obvious successor' : `${f.successor.thin ? 'Closest active person' : 'Suggested successor'}: ${f.successor.label}`),
          f.successor ? h('ul', null, f.successor.why.map(w => h('li', null, w))) : h('p', null, f.noSuccessorReason),
          f.successor?.thin ? h('p', null, 'They barely know these files. Plan on pairing them closely, or choose someone else.') : null,
          f.second ? h('p', { class: 'muted' }, `Also possible: ${f.second.label}`) : null),
        h('div', null,
          h('h4', null, 'Write these down first'),
          h('ul', { class: 'first' }, f.filesFirst.map(x => h('li', null, h('span', { class: ds.kind === 'repo' ? 'mono' : '' }, x.path), h('small', null, x.why)))),
          h('h4', null, 'Checklist'),
          h('ul', { class: 'checks' }, f.checklist.map(c => h('li', null, h('label', null, h('input', { type: 'checkbox' }), h('span', null, c))))))));
  }

  function drawAffected() {
    if (!state.key) return;
    const list = [...ds.hops(state.key)].filter(([, s]) => s.state !== 'weakened')
      .sort((a, b) => a[1].hop - b[1].hop || b[1].rank - a[1].rank);
    if (!list.length) { replace(affectedBody, h('p', null, 'Nothing stalls or slows.')); return; }
    replace(affectedBody,
      h('table', null,
        h('thead', null, h('tr', null, h('th', null, ds.words.item), h('th', null, 'Effect'), h('th', null, 'Why'))),
        h('tbody', null, list.slice(0, 150).map(([id, s]) => h('tr', null,
          h('td', null, h('button', { type: 'button', class: `link ${ds.kind === 'repo' ? 'mono' : ''}`, onclick: () => inspect(id) }, ds.pathOf(id))),
          h('td', null, s.state === 'stalled' ? ds.words.stalled : ds.words.delayed),
          h('td', null, ds.detail(id, state.key).why || ''))))),
      list.length > 150 ? h('p', { class: 'muted' }, `${num(list.length - 150)} more not listed.`) : null);
  }

  function select(key) {
    state.key = key;
    // Keep the address shareable without adding history entries.
    history.replaceState(null, '', `${base}/${encodeURIComponent(key.startsWith('person:') ? key.slice(7) : key)}`);
    state.mode = 'gone';
    inspector.hidden = true;
    modeGone.setAttribute('aria-pressed', 'true');
    modePlan.setAttribute('aria-pressed', 'false');
    drawPeople(); drawStory(); drawNumbers(); drawPlan();
    if (affected.open) drawAffected();
    if (state.seen) playAfter(true);
  }

  drawPeople(); drawStory(); drawNumbers(); drawPlan();
  // Play the first departure when the second map is on screen, after a moment to take in "Today".
  observer = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting) || state.seen) return;
    state.seen = true;
    observer.disconnect();
    timers.push(setTimeout(() => playAfter(true), 900));
  }, { threshold: 0.3 });
  observer.observe(afterBox);

  // Rank the candidates in the background, a step at a time, so the page stays responsive.
  const rank = () => { const more = ds.rankStep(); if (more) timers.push(setTimeout(rank, 0)); else drawPeople(); };
  timers.push(setTimeout(rank, 60));

  document.title = `${ds.title} · Fault Line`;
  say(`The map of ${ds.title} is ready.`);
}

/* ---------- routes ---------- */

async function openExample(slug, who) {
  const mine = ++turn;
  setCurrent(`#/example/${slug}`);
  try {
    const scan = await loadExample(slug);
    if (mine !== turn) return;
    const meta = examples.find(e => e.slug === slug) || null;
    show(repoDataset(scan, { example: meta }), { base: `#/example/${slug}`, who });
  } catch (e) {
    if (mine === turn) notice('That example could not be loaded', e.message, h('a', { class: 'chip', href: '#/demo' }, 'Open the demo company'));
  }
}

function openDemo(who) {
  turn++;
  setCurrent('#/demo');
  show(demoDataset(), { base: '#/demo', who });
}

async function openRepo(repo, names = false, who = null) {
  const mine = ++turn;
  setCurrent('');
  scanAbort?.abort();
  const key = `${repo.toLowerCase()}|${names}`;
  const draw = scan => show(repoDataset(scan, { showNames: names }), { namesOn: names, onNames: on => openRepo(repo, on), base: `#/repo/${repo}`, who });
  if (scans.has(key)) { draw(scans.get(key)); return; }
  const onProgress = progress(repo);
  scanAbort = new AbortController();
  const { signal } = scanAbort;
  try {
    await accountReady; // a signed-in scan sends the name differently, so know which this is before sending it
    if (mine !== turn) return;
    const scan = await scanRepo(repo, { names, signedIn: !!account.signedIn, onProgress: p => mine === turn && onProgress(p), signal });
    if (mine !== turn) return;
    scans.set(key, scan);
    draw(scan);
  } catch (e) {
    if (mine !== turn || e.name === 'AbortError') return;
    if (e.code === 'signin') return expired();
    const offer = e.code === 'not_found' && account.available && !account.signedIn;
    const more = offer ? ' Sign in with GitHub to scan your private repositories.' : e.code === 'not_found' && !account.available ? ' Only public repositories can be scanned here.' : '';
    notice(`Could not map ${repo}`, e.message + more,
      offer ? signInLink('Sign in with GitHub', 'chip') : null,
      e.code === 'no_access' ? h('a', { class: 'chip', href: account.installUrl }, 'Choose repositories on GitHub') : null,
      h('button', { type: 'button', class: 'primary', onclick: () => openRepo(repo, names) }, 'Try again'),
      h('a', { class: 'chip', href: '#/example/flask' }, 'Open an example instead'));
  }
}

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (scanAbort && parts[0] !== 'repo') scanAbort.abort();
  // Switching from far down the page: come back to the top of the new map.
  if (stage.getBoundingClientRect().top < 0) stage.scrollIntoView();
  const who = i => { try { return parts[i] ? decodeURIComponent(parts[i]) : null; } catch { return null; } };
  if (parts[0] === 'demo') return openDemo(who(1));
  if (parts[0] === 'yours') return openYours();
  if (parts[0] === 'signin') {
    turn++;
    const [title, message] = parts[1] === 'cancelled' ? ['Sign-in cancelled', 'Nothing was shared with Fault Line.']
      : parts[1] === 'setup' ? ['Sign-in is not set up correctly', 'GitHub refused this site’s app settings. Nothing was shared with Fault Line.']
        : ['Sign-in did not work', 'Nothing was shared with Fault Line. Please try once more.'];
    return notice(title, message,
      signInLink('Sign in with GitHub', 'chip'), h('a', { class: 'chip', href: '#/example/flask' }, 'Open an example instead'));
  }
  if (parts[0] === 'repo') {
    const ref = parseRepo(`${parts[1]}/${parts[2]}`);
    if (ref && parts.length <= 4) return openRepo(`${ref.owner}/${ref.repo}`, false, who(3));
  }
  const known = parts[0] === 'example' && EXAMPLE_ORDER.includes(parts[1]);
  return openExample(known ? parts[1] : 'flask', known ? who(2) : null);
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const ref = parseRepo(input.value);
  formError.textContent = ref ? '' : 'Enter a GitHub repository, like pallets/flask or https://github.com/pallets/flask.';
  input.setAttribute('aria-invalid', String(!ref));
  if (!ref) { input.focus(); return; }
  const next = `#/repo/${ref.owner}/${ref.repo}`;
  if (location.hash === next) route(); else location.hash = next;
  stage.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
});
window.addEventListener('keydown', e => { if (e.key === 'Escape') { closeInspector(); tip.hidden = true; } });
window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
window.addEventListener('hashchange', route);
skipLink();

(async () => {
  try { examples = await loadExampleIndex(); } catch { examples = []; }
  drawChips();
  route();
})();
