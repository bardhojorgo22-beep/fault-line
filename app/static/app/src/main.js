// Fault Line: org x-ray (landing), cascade animation, time scrubber, explain panel, preset scenarios.
// The engine runs HERE, in the browser, on the graph the resolver returns. That graph is already filtered to what
// the signed-in user may see (server side), so nothing here can show more than the user can open.
import './style.css';
import { invoke, rovo } from '@forge/bridge';
import { simulate, indexGraph, resolveConfig, computeCriticality, resilience, personExposure, itemKnowledge, backupCandidates, ORG_NAME, SITE_MIXED_NOTE, SITE_MIXED_SHORT, scenarioHeadline, SCORE_HELP, briefing, PLAIN, generateDemoCompany } from '../../../src/engine/index.js';
import { scanProgressText, afterScanView } from '../../../src/engine/scanprogress.js';
import { openSeed } from './seed.js';
import { openAbout } from './about.js';
import { renderHeal } from './heal.js';
import { onActivate, wirePopover } from './a11y.js';
import { tokens } from './tokens.js';
import { buildLayout, reshape, fitCamera, drawMap, missed } from './mapview.js';
import { playPlan, counterAt, playLabel } from './play.js';
import { openSplit, afterTitle } from './split.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Colours come from the tokens in style.css (see tokens.js); there are no colour literals in this file.
// Reduced motion: no ripples or pulses, the cascade shows its end state at once, the layout settles before the first frame.
const RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
// Jira shows deleted or deactivated accounts as "Former user" (the real name is hidden by Atlassian).
const isFormer = p => /^former user$/i.test(p?.name || '');

export const S = {
  dataset: 'demo', graph: null, notes: [], scannedAt: null, cfg: resolveConfig(), idx: null, crit: null, res: null, exposure: null,
  ranked: null, presets: [], result: null, rows: new Map(), day: 0, selected: null, hover: null, revealAt: 0, playing: null,
  nodes: [], links: [], byId: new Map(), cam: { k: 1, x: 0, y: 0 }, userMoved: false, sim: null, rovo: false, frameHook: null,
};

// ---------------------------------------------------------------- data
async function boot() {
  const tb = performance.now();
  const b = await invoke('bootstrap').catch(() => null);
  S.timing = { bootMs: Math.round(performance.now() - tb) };
  S.dataset = b?.settings?.dataset === 'site' ? 'site' : 'demo';
  rovo.isEnabled().then(v => { S.rovo = !!v; S.rovoChecked = true; $('agentBtn').hidden = !v; }).catch(() => {});
  wireUi();
  await load(S.dataset, { persist: false }); // first load: nothing changed, so nothing to save
  // Resume an unfinished scan this user started.
  const st = await invoke('scanStatus').catch(() => null);
  if (st?.job?.status === 'running' && st.job.mine) {
    // Never resume silently: record it, and say whose scan this is and when it started.
    await invoke('scanResumed').catch(() => null);
    const at = st.job.startedAt ? new Date(st.job.startedAt).toLocaleString() : 'earlier';
    $('notice').className = 'site';
    $('notice').textContent = `Resuming the scan you started at ${at}…`;
    scan(true);
  }
}

export async function load(dataset, { persist = true } = {}) {
  S.dataset = dataset;
  if (dataset === 'site') S.bgNote = null;
  $('dsDemo').setAttribute('aria-checked', String(dataset === 'demo'));
  $('dsSite').setAttribute('aria-checked', String(dataset === 'site'));
  $('scanBtn').hidden = dataset !== 'site';
  if (persist) invoke('setDataset', { dataset }).catch(() => {});
  clearScenario(false);
  $('side').innerHTML = '<p class="small">Loading…</p>';
  // The demo company is generated in the browser (deterministic, same as the server's): no backend call, no storage read.
  const tg = performance.now();
  const r = dataset === 'demo' ? { ok: true, dataset: 'demo', graph: generateDemoCompany(), notes: [] } : await invoke('graph', { dataset }).catch(e => ({ ok: false, error: String(e) }));
  if (S.timing && S.timing.dataMs == null) S.timing.dataMs = Math.round(performance.now() - tg);
  if (!r.ok) return showEmpty(r.error);
  $('empty').hidden = true;
  $('legend').hidden = false;
  if (dataset === 'site') $('scanBtn').textContent = 'Rescan';
  S.graph = r.graph; S.notes = r.notes || []; S.scannedAt = r.scannedAt;
  analyse();
  buildMap();
  renderNotice();
  renderOverview();
  renderHero();
  renderBriefing();
  loaded();
}
// Hide the loading screen; on the first load, keep the real timings for the About dialog.
function loaded() {
  $('boot').hidden = true;
  if (S.timing && S.timing.readyMs == null) {
    S.timing.readyMs = Math.round(performance.now());
    const fcp = performance.getEntriesByName?.('first-contentful-paint')?.[0];
    S.timing.firstPaintMs = fcp ? Math.round(fcp.startTime) : null;
  }
}

function renderBriefing() {
  const el = $('briefing');
  const b = S.brief;
  if (!S.graph || S.result || !b) { el.hidden = true; return; }
  const rows = b.rows.map((r, i) => {
    const former = r.type === 'person' && isFormer(peopleOf(r.id));
    const label = r.label; // engine/briefing.js displayLabel: the agent prints the same name
    return `<li data-b="${i}" tabindex="0" role="button" class="${r.type === 'person' ? '' : 'group'}" aria-label="${esc(`${label}: ${r.affected} ${PLAIN.affected}; ${r.line}. Press to see it on the map.`)}">
      <span class="n" title="${esc(label)}">${esc(label)}${former ? ' <span class="small">(left the site)</span>' : ''}</span>
      <div class="bar" aria-hidden="true"><i class="w${r.bar}"></i></div>
      <span class="small aff">${r.affected} ${PLAIN.affected}</span>
      <span class="small line">${esc(r.line)}</span></li>`;
  }).join('');
  // Compact on purpose: story, one why line, then the list; the map below keeps at least half the height (style.css).
  // Resilience lives in the side panel only.
  el.innerHTML = `<div class="bstory">
      <p class="story">${esc(b.story)}</p>
      ${playLabel(b) ? `<button class="primary playfail" id="playFail" type="button">▶ ${esc(playLabel(b))}</button>` : ''}
      <p class="why"><span>${esc(b.why)}</span> <button class="q" id="whyQ" type="button" aria-label="How Fault Line finds these dependencies" aria-controls="whyPop" aria-expanded="false">?</button></p>
      <p class="whypop" id="whyPop" role="note" hidden>${esc(b.whyDetail)}</p>
    </div>
    <div class="blist">
      <h2 title="${esc(PLAIN.ranking)}">Who your team can least afford to lose <span class="small">· press a row to see it on the map</span></h2>
      ${rows ? `<ul class="list brank" title="${esc(PLAIN.ranking)}">${rows}</ul>` : '<p class="small">Nobody\'s absence stalls or delays any work item.</p>'}
    </div>`;
  el.hidden = false;
  wirePopover($('whyQ'), $('whyPop'));
  if ($('playFail')) $('playFail').onclick = () => playFailure();
  el.querySelectorAll('[data-b]').forEach(li => onActivate(li, () => { const r = b.rows[+li.dataset.b]; runScenario({ type: r.type, id: r.id }); }));
}
const peopleOf = id => S.graph.people.find(p => p.id === id);

function analyse() {
  const t0 = performance.now();
  S.idx = indexGraph(S.graph, S.cfg);
  S.crit = computeCriticality(S.idx);
  S.res = resilience(S.idx, S.crit);
  S.exposure = new Map(personExposure(S.idx, S.crit).map(p => [p.personId, p]));
  // Rank everyone (and every team and vendor) by simulated impact: the same cascade the scenario view runs, and the
  // same module (engine/briefing.js) the Rovo agent uses, so page and agent give the same numbers.
  S.brief = briefing(S.graph, { config: S.cfg });
  const peopleById = new Map(S.graph.people.map(p => [p.id, p]));
  S.ranked = S.brief.people.map(x => ({ p: peopleById.get(x.id), s: x.s }));
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const groups = S.brief.groups.map(g => ({ type: g.type, id: g.id, label: `${cap(g.label)} ${g.type === 'team' ? 'is unavailable' : 'pulls out'}`, s: g.s }));
  const topTeam = groups.find(g => g.type === 'team'); // briefing order: most work items affected
  S.presets = [
    ...(S.ranked[0] ? [{ type: 'person', id: S.ranked[0].p.id, label: `${S.ranked[0].p.name} is out tomorrow`, s: S.ranked[0].s, hint: 'most work items affected' }] : []),
    ...(topTeam ? [{ ...topTeam, hint: 'most exposed team' }] : []),
    ...groups.filter(g => g.type === 'vendor').map(g => ({ ...g, hint: 'external contractor' })),
  ];
  // Headline for the overview: the top preset, simulated by the same engine (no invented numbers).
  const top = S.presets[0];
  S.heroOverview = null;
  if (top) {
    const h = scenarioHeadline(simulate(S.graph, { remove: top, config: S.cfg }));
    S.heroOverview = `${top.type === 'person' ? 'Biggest single-person risk' : 'Biggest risk'}: ${h.charAt(0).toLowerCase()}${h.slice(1)}`;
  }
  S.analysisMs = Math.round(performance.now() - t0);
}

function renderHero() {
  const el = $('hero');
  // With the Briefing on screen its story is the headline; the map's own headline only shows in a scenario.
  // While "Play the failure" runs, the headline waits for the end of the sequence.
  const text = S.play ? null : S.result ? scenarioHeadline(S.result) : (S.brief?.top ? null : S.heroOverview);
  el.textContent = text || '';
  el.hidden = !text;
}

// ---------------------------------------------------------------- map (layout, fit and drawing live in mapview.js)
const canvas = $('map');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  const r = canvas.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1; W = r.width; H = r.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
// Screen boxes (canvas pixels) the map keeps clear: the headline and legend on top, the scrubber at the bottom.
function reserved() {
  const c = canvas.getBoundingClientRect();
  const box = el => { if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? [r.left - c.left, r.top - c.top, r.right - c.left, r.bottom - c.top] : null; };
  const top = [box($('hero')), box($('legend')), box($('counter'))].filter(Boolean);
  const scrub = box($('scrub'));
  return { avoid: [...top, ...(scrub ? [scrub] : [])], top: top.length ? Math.max(...top.map(b => b[3])) : 0, bottom: scrub ? H - scrub[1] : 0 };
}
const aspectOf = rv => W / Math.max(1, H - rv.top - rv.bottom);
function fit(rv = reserved()) { if (!S.nodes.length || !W) return; S.cam = fitCamera(S.nodes, W, H, rv); }
new ResizeObserver(() => {
  resize();
  const rv = reserved();
  // The panel changed shape (Rovo panel, sidebar): re-shape the layout to the new panel, then fit it again.
  if (S.layout && W && Math.abs(Math.log(aspectOf(rv) / S.layout.aspect)) > 0.25) reshape(S.layout, aspectOf(rv), RM.matches);
  if (!S.userMoved) fit(rv);
}).observe(canvas);

function buildMap() {
  if (S.sim) S.sim.stop();
  resize();
  const L = buildLayout(S.graph, { exposure: S.exposure, idx: S.idx, T: tokens(), aspect: W ? aspectOf(reserved()) : 1.6, reducedMotion: RM.matches, isFormer });
  S.layout = L; S.nodes = L.nodes; S.links = L.links; S.byId = L.byId; S.sim = L.sim; S.layoutMs = L.layoutMs; S.userMoved = false;
  fit();
}

function rowFor(id) { return S.result ? S.rows.get(id) : null; }

function loop(now) {
  if (S.play) tickPlay(now);
  const rv = W ? reserved() : null;
  if (S.sim && S.sim.alpha() > S.sim.alphaMin()) { S.sim.tick(); if (!S.userMoved) fit(rv); }
  if (S.graph && W) {
    const d0 = performance.now();
    const T = tokens();
    const top3 = new Set((S.ranked || []).slice(0, 3).map(r => r.p.id));
    const out = drawMap(ctx, { ...S, top3 }, { W, H, DPR, rm: RM.matches, avoid: rv.avoid, font: T.font }, now, T);
    S.lastDrawMs = performance.now() - d0; S.labelsShown = out.labelsShown; S.labelBoxes = out.labelBoxes;
  } else if (W) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); } // no data: no stale map
  if (S.frameHook) S.frameHook(now);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- interaction
const camKx = () => S.cam.kx ?? S.cam.k, camKy = () => S.cam.ky ?? S.cam.k;
function worldAt(ev) { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left - S.cam.x) / camKx(), y: (ev.clientY - r.top - S.cam.y) / camKy() }; }
function nodeAt(ev) { if (!S.sim) return null; const p = worldAt(ev); return S.sim.find(p.x, p.y, 12 / Math.min(camKx(), camKy()) + 4) || null; }
let drag = null;
canvas.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, cx: S.cam.x, cy: S.cam.y, moved: false }; canvas.setPointerCapture(ev.pointerId); });
canvas.addEventListener('pointermove', ev => {
  if (drag) {
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; S.userMoved = true; S.cam.x = drag.cx + dx; S.cam.y = drag.cy + dy; }
    return;
  }
  const n = nodeAt(ev);
  S.hover = n;
  canvas.classList.toggle('pointer', !!n);
  const tip = $('tip');
  if (!n) { tip.hidden = true; return; }
  tip.innerHTML = tipHtml(n);
  const r = canvas.getBoundingClientRect();
  tip.style.left = `${Math.min(ev.clientX - r.left + 14, W - 310)}px`;
  tip.style.top = `${ev.clientY - r.top + 14}px`;
  tip.hidden = false;
});
canvas.addEventListener('pointerup', ev => {
  const wasDrag = drag?.moved; drag = null;
  if (wasDrag) return;
  const n = nodeAt(ev);
  if (!n) return;
  if (n.kind === 'person' && !S.result) runScenario({ type: 'person', id: n.id });
  else selectItem(n.id);
});
canvas.addEventListener('pointerleave', () => { S.hover = null; $('tip').hidden = true; });
canvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  const r = canvas.getBoundingClientRect();
  const mx = ev.clientX - r.left, my = ev.clientY - r.top;
  const f = Math.exp(-ev.deltaY * 0.0015);
  const k = Math.min(6, Math.max(0.3, S.cam.k * f)), g = k / S.cam.k;
  S.cam.x = mx - (mx - S.cam.x) * g; S.cam.y = my - (my - S.cam.y) * g; S.cam.k = k; S.cam.kx = camKx() * g; S.cam.ky = camKy() * g; S.userMoved = true;
}, { passive: false });

function tipHtml(n) {
  if (n.kind === 'person') {
    const p = S.graph.people.find(x => x.id === n.id);
    const ex = S.exposure.get(n.id);
    const team = (S.graph.teams || []).find(t => t.id === p.teamId)?.name;
    const vendor = (S.graph.vendors || []).find(v => v.id === p.vendorId)?.name;
    if (isFormer(p)) return `<b>Former user</b><br>An account that is deleted or deactivated on this site; Atlassian hides its name.<br>Work only this account held has no active owner: ${ex?.soleItems.length || 0} open item(s).`;
    return `<b>${esc(p.name)}</b>${p.title ? ` · ${esc(p.title)}` : ''}<br>${team ? `Team ${esc(team)}` : 'No team'}${vendor ? ` · ${esc(vendor)}` : ''}<br>Only person on ${ex?.soleItems.length || 0} open item(s)${S.result ? '' : '<br><span class="small">Click to simulate their absence</span>'}`;
  }
  const row = rowFor(n.id);
  const k = itemKnowledge(S.idx, n.id);
  const title = n.kind === 'work' ? `${esc(n.name)} ${esc(S.idx.work.get(n.id)?.title)}` : esc(n.name);
  return `<b>${title}</b><br>${k.contributors} contributor(s)${k.sole ? ' · <b>only one</b>' : ''} · criticality ${Math.round((S.crit.get(n.id)?.score || 0) * 10) / 10}${row ? `<br><span class="pill ${row.state}">${row.state}</span>${row.atRisk ? ` <span class="pill risk">misses ${esc(row.dueDate)}</span>` : ''}` : ''}<br><span class="small">Click to explain</span>`;
}

// ---------------------------------------------------------------- scenario
export function runScenario(remove, opts = {}) {
  const t0 = performance.now();
  S.result = simulate(S.graph, { remove, config: S.cfg });
  S.simMs = Math.round(performance.now() - t0);
  S.rows = new Map(S.result.affected.map(r => [r.id, r]));
  S.revealAt = performance.now();
  S.play = null; S.revealStepMs = undefined; S.fadeFrom = undefined; $('counter').hidden = true;
  if (opts.play) { // one timeline (play.js) drives the cascade, the counter and the day
    S.playRemove = remove; S.playPlan = playPlan(S.result, S.cfg.horizonDays);
    if (!RM.matches) {
      const t = performance.now();
      S.play = { start: t };
      S.fadeFrom = t; S.fadeMs = S.playPlan.fadeMs; S.revealAt = t + S.playPlan.fadeMs; S.revealStepMs = S.playPlan.stepMs;
    }
  }
  S.selected = null;
  setDay(0);
  $('scrub').hidden = false;
  // Run the scrubber to the last due-date miss (some fall after the horizon), so the counter can reach the tile's number.
  S.maxDay = Math.max(S.cfg.horizonDays, ...S.result.affected.map(a => a.slipsOnDay ?? 0));
  $('day').max = String(S.maxDay);
  renderScenario();
  renderHero();
  renderBriefing();
  if (opts.play) {
    if (S.play) { renderCounter(counterAt(S.result, S.playPlan, 0)); return; }
    return endPlay(); // reduced motion: the end state at once
  }
  if (RM.matches) setDay(S.maxDay); // reduced motion: show the end state; the scrubber still works by hand
  else play(true);
}

// "Play the failure": the Briefing's top person (the same person as its story sentence), as one ~7 s sequence:
// the person fades out, the cascade spreads along the real reason chains, the counter counts, the headline ends it.
export function playFailure() {
  const top = S.brief?.top;
  if (top) runScenario({ type: 'person', id: top.id }, { play: true });
}
function tickPlay(now) {
  const c = counterAt(S.result, S.playPlan, now - S.play.start);
  if (c.day !== S.day) setDay(c.day);
  renderCounter(c);
  if (c.done) endPlay();
}
// End of the sequence, or Escape: jump to the end state (all revealed, last day, final counter = engine summary).
function endPlay() {
  if ($('scenNums')) { $('scenNums').hidden = false; $('scenWait')?.remove(); } // side-panel numbers only after the sequence
  S.play = null; S.fadeFrom = undefined; S.revealAt = -1e9;
  setDay(S.maxDay);
  renderCounter(counterAt(S.result, S.playPlan, S.playPlan.totalMs));
  renderHero();
}
function renderCounter(c) {
  $('counter').hidden = false;
  $('escHint').hidden = !S.play;
  for (const [id, v] of [['cS', c.stalled], ['cD', c.delayed], ['cM', c.missed]]) if ($(id).textContent !== String(v)) $(id).textContent = String(v);
}
function clearScenario(render = true) {
  S.result = null; S.rows = new Map(); S.selected = null; stopPlay();
  S.play = null; S.fadeFrom = undefined; S.revealStepMs = undefined; $('counter').hidden = true;
  $('scrub').hidden = true;
  if (render && S.graph) { renderOverview(); renderHero(); renderBriefing(); }
}
function setDay(d) {
  S.day = d; $('day').value = String(d);
  if (!S.result) return;
  const date = addDays(S.result.meta.asOf, d);
  const m = S.result.affected.filter(r => missed(r, S.day)).length;
  $('dayLabel').innerHTML = `Day ${d} · ${date} · <b>${m}</b> of ${S.result.summary.atRisk} due date${S.result.summary.atRisk === 1 ? '' : 's'} missed · ${S.result.summary.stalled} stalled`;
}
function play(fromStart) {
  stopPlay();
  if (fromStart) setDay(0);
  $('play').textContent = '❚❚';
  const t = setTimeout(() => {
    S.playing = setInterval(() => { if (S.day >= S.maxDay) return stopPlay(); setDay(S.day + 1); }, 220);
  }, fromStart ? 1400 : 0); // let the ripple finish first
  S.playing = t;
}
function stopPlay() { clearInterval(S.playing); clearTimeout(S.playing); S.playing = null; $('play').textContent = '▶'; }
function addDays(date, n) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// ---------------------------------------------------------------- side panel
const nameOf = id => (S.idx.work.get(id)?.key) || S.idx.docs.get(id)?.title || S.graph.people.find(p => p.id === id)?.name || id;

function renderNotice() {
  const el = $('notice');
  if (S.dataset === 'demo') {
    el.className = '';
    // A background scan of this site reports here, after the SYNTHETIC label, so the label never disappears.
    el.innerHTML = S.bgNote
      ? `<b>SYNTHETIC</b> demo data (${esc(ORG_NAME)}, fictional) · <b>HEURISTIC</b> model · ${esc(S.bgNote)}`
      : `<b>SYNTHETIC</b> demo data: ${esc(ORG_NAME)}, a fictional software company. Every person and item is invented. · The model is a <b>HEURISTIC</b>: it shows the consequences of its stated assumptions, not a measurement.`;
  } else {
    el.className = 'site';
    const ago = S.scannedAt ? `${Math.max(0, Math.round((Date.now() - Date.parse(S.scannedAt)) / 60000))} min ago` : 'unknown';
    // The mixed-data clause comes right after "real data", in its short form, so a one-line banner never cuts it off.
    el.innerHTML = `This site: <b>real data</b>${S.graph.meta?.syntheticItems ? ` · <span title="${esc(SITE_MIXED_NOTE)}">${esc(SITE_MIXED_SHORT)}</span>` : ''} · snapshot scanned ${ago}. Only items you can open are shown. · <b>HEURISTIC</b> model, not a measurement.`;
  }
}

function renderOverview() {
  const res = S.res;
  const costs = res.topCosts.slice(0, 6);
  $('side').innerHTML = `
    <h3>Resilience</h3>
    <div class="score" title="${esc(SCORE_HELP.resilience)}"><span class="big">${res.score}</span><span class="small">/ 100</span></div>
    <p class="small help">${esc(PLAIN.resilience)}</p>
    ${S.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    <h3>Try a scenario</h3>
    <div class="presets">${S.presets.map((p, i) => `<button data-preset="${i}"><span>${esc(p.label)}</span><span class="pill" title="Scenario impact ${p.s.impactScore}/100">${p.s.stalled + p.s.delayed} ${PLAIN.affected}</span></button>`).join('') || '<p class="small">No absence stalls or delays anything.</p>'}</div>
    <h3>Most fragile work</h3>
    <ul class="list">${costs.map(c => `<li data-item="${esc(c.id)}" tabindex="0" role="button"><span class="n">${esc(nameOf(c.id))}</span><span class="small">${esc(c.why)}</span></li>`).join('')}</ul>
    <div id="explain"></div>
    <p class="small">${S.graph.people.length} people · ${S.graph.workItems.length} work items · ${S.graph.docs.length} pages · analysis ${S.analysisMs} ms</p>`;
  $('side').querySelectorAll('[data-preset]').forEach(b => { b.onclick = () => runScenario(S.presets[+b.dataset.preset]); });
  $('side').querySelectorAll('[data-item]').forEach(li => onActivate(li, () => selectItem(li.dataset.item)));
}

// Before/after: two small maps, today and the day after the scenario's person/team/vendor is gone (split.js).
function openCompare() {
  if (!S.result) return;
  const label = S.result.meta.scenario.label;
  const card = modal(`<h2>Before and after</h2>
    <div class="split">
      <figure><figcaption><b>Today</b> <span class="small" id="capL"></span></figcaption><canvas id="splitL" aria-label="Map today"></canvas></figure>
      <figure><figcaption><b>${esc(afterTitle(label))}</b> <span class="small" id="capR"></span></figcaption><canvas id="splitR" aria-label="${esc(afterTitle(label))}"></canvas></figure>
    </div>
    <p class="small">Dashed red: the connections that drop out with ${esc(label)}. Same scenario and numbers as the main map.</p>
    <div class="row"><button id="splitReplay" type="button">↻ Replay</button><button id="close" type="button">Close</button></div>`);
  card.classList.add('wide');
  const sum = openSplit(card, S, { rm: RM.matches });
  card.querySelector('#capL').textContent = `${sum.today.connections} connections`;
  card.querySelector('#capR').textContent = `${sum.after.lost} connections lost · ${sum.after.stalled} stalled · ${sum.after.delayed} delayed`;
  card.querySelector('#close').onclick = closeModal;
  card.querySelector('#close').focus();
}

function renderScenario() {
  const r = S.result, s = r.summary;
  const rows = r.affected.filter(a => a.state !== 'weakened');
  $('side').innerHTML = `
    <button id="back">← Overview</button>
    <h3>Scenario</h3>
    <div><b>${esc(r.meta.scenario.label)}</b> becomes unavailable${r.meta.scenario.removedPeople.length > 1 ? ` (${r.meta.scenario.removedPeople.length} people)` : ''}.</div>
    ${S.play ? '<p class="small" id="scenWait">The numbers appear when the sequence ends.</p>' : ''}
    <div id="scenNums"${S.play ? ' hidden' : ''}>
    <div class="tiles mt">
      <div class="tile stalled"><div class="v">${s.stalled}</div><div class="small">stalled</div></div>
      <div class="tile delayed"><div class="v">${s.delayed}</div><div class="small">delayed</div></div>
      <div class="tile risk"><div class="v">${s.atRisk}</div><div class="small">miss a due date</div></div>
    </div>
    <p class="small">${s.orphanedDocs} orphaned page(s) · ${s.weakened} weakened</p>
    <div class="score" title="${esc(SCORE_HELP.impact)}"><span class="big">${s.impactScore}</span><span class="small">/ 100 scenario impact</span></div>
    <p class="small help">${esc(SCORE_HELP.impact)}</p>
    <div class="score" title="${esc(SCORE_HELP.resilience)}"><span class="mid">${s.resilienceBefore}</span><span class="arrow">→ ${s.resilienceAfter}</span><span class="small">resilience</span></div>
    <p class="small help">${esc(SCORE_HELP.resilience)}</p>
    </div>
    <div class="row mt"><button id="splitBtn" type="button">⇆ Before / after</button></div>
    ${S.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    ${r.meta.scenario.type === 'person' ? '<h3>Heal</h3><div id="heal"><button id="healBtn">Suggest handovers</button></div>' : ''}
    <div id="explain"></div>
    <h3>Affected (${rows.length})</h3>
    <ul class="list">${rows.slice(0, 60).map(a => `<li data-item="${esc(a.id)}" tabindex="0" role="button"><span class="n">${esc(a.kind === 'work' ? `${a.name} ${a.title}` : a.title)}</span><span><span class="pill ${a.state}">${a.state === 'orphaned-doc' ? 'orphaned' : a.state}</span>${a.atRisk ? ' <span class="pill risk">due</span>' : ''}</span></li>`).join('') || '<li>Nothing stalls or slips.</li>'}</ul>
    <h3>Assumptions</h3>
    <p class="small">Backup ramp-up ${r.meta.config.rampUpDays} d · orphaned page costs ${r.meta.config.docLossDays} d · dependency slack ${r.meta.config.dependencySlackDays} d · horizon ${r.meta.config.horizonDays} d. Stalled = nobody nearby has worked on it or its neighbours.</p>
    <div class="row">${S.rovo ? '<button id="askAgent">Ask the agent about this</button>' : ''}${S.dataset === 'site' ? '<button id="publish">Publish findings</button>' : ''}</div>
    <p class="small">computed in ${S.simMs} ms in your browser</p>`;
  $('back').onclick = () => clearScenario();
  $('splitBtn').onclick = () => openCompare();
  if ($('healBtn')) $('healBtn').onclick = () => renderHeal($('heal'), r.meta.scenario.id);
  $('side').querySelectorAll('[data-item]').forEach(li => onActivate(li, () => selectItem(li.dataset.item)));
  if ($('askAgent')) $('askAgent').onclick = () => askAgent();
  if ($('publish')) $('publish').onclick = async () => {
    $('publish').disabled = true; $('publish').textContent = 'Publishing…';
    const out = await invoke('publish', { remove: { type: r.meta.scenario.type, id: r.meta.scenario.id } }).catch(e => ({ ok: false, error: String(e) }));
    $('publish').textContent = out.ok ? (out.text || 'Done').slice(0, 120) : `Failed: ${out.error}`.slice(0, 120);
  };
}

function selectItem(id) {
  S.selected = id;
  document.querySelectorAll('#side [data-item]').forEach(li => li.classList.toggle('sel', li.dataset.item === id));
  const el = $('explain');
  if (!el) return;
  const row = rowFor(id);
  const isWork = !!S.idx.work.get(id);
  const title = isWork ? `${S.idx.work.get(id).key} ${S.idx.work.get(id).title}` : S.idx.docs.get(id)?.title;
  const k = itemKnowledge(S.idx, id);
  const contributors = S.idx.contributorsOf(id).map(c => `${nameOf(c.personId)} (${c.score})`).join(', ') || 'nobody';
  let body;
  if (row) {
    body = `<div><span class="pill ${row.state}">${row.state}</span>${row.atRisk ? ` <span class="pill risk">misses its due date ${esc(row.dueDate)}${row.slipsOnDay != null ? ` (day ${row.slipsOnDay})` : ''}</span>` : ''}</div>
      ${row.reasons.map(x => `<p>${esc(x.text)}</p><ul class="chain">${x.path.map(p => `<li class="${S.graph.people.some(pp => pp.id === p) ? 'person' : ''}">${esc(nameOf(p))}</li>`).join('')}</ul>`).join('')}
      <p>${row.backups.length ? `Could cover: ${row.backups.map(b => `${esc(b.name)} (${b.score})`).join(', ')}` : row.reasons[0]?.kind === 'blocked-by' ? 'Its own people are still here: it is waiting on the chain above.' : 'Nobody nearby has worked on it or its neighbours.'}</p>
      ${row.projectedFinish ? `<p class="small">Projected finish ${esc(row.projectedFinish)}</p>` : ''}`;
  } else {
    const backups = k.sole ? backupCandidates(S.idx, id, new Set([k.topPersonId])).map(b => nameOf(b.personId)) : [];
    body = `<p>Contributors: ${esc(contributors)}.</p>${k.sole ? `<p><b>Only one person</b> holds it. ${backups.length ? `Nearby people who could learn it: ${esc(backups.join(', '))}.` : 'Nobody nearby has worked on its neighbours.'}</p>` : ''}
      ${S.result ? '<p class="small">Not affected in this scenario.</p>' : ''}`;
  }
  el.innerHTML = `<div class="explain"><b>${esc(title)}</b>${body}</div>`;
}

function askAgent() {
  const sc = S.result?.meta.scenario;
  const prompt = sc ? `Using dataset ${S.dataset}: what happens if ${sc.label.replace(/^team |^vendor /, '')} becomes unavailable? Show the reason chains.` : `Using dataset ${S.dataset}: where are we most fragile?`;
  rovo.open({ type: 'forge', agentName: 'Fault Line', agentKey: 'fault-line-agent', prompt }).catch(() => {});
}

function showEmpty(error) {
  loaded();
  S.graph = null; S.nodes = []; S.links = []; if (S.sim) S.sim.stop(); S.sim = null;
  $('hero').hidden = true;
  $('briefing').hidden = true; S.brief = null;
  $('legend').hidden = true;
  $('scanBtn').textContent = 'Scan';
  const ctxNoScan = /No scan|scan this site|Scan/i.test(error || '');
  $('empty').hidden = false;
  $('empty').innerHTML = `<div class="box"><h2>${ctxNoScan ? 'This site has not been scanned yet' : 'Nothing to show'}</h2>
    <p>${esc(ctxNoScan ? 'Fault Line reads work items, links and pages (read-only) and keeps a snapshot in app storage. Each person only ever sees items they can open.' : error)}</p>
    <div class="row center">${ctxNoScan ? '<button class="primary" id="emptyScan">Scan this site</button>' : ''}<button id="emptyDemo">View the demo company</button></div></div>`;
  $('side').innerHTML = '<p class="small">Pick the demo company, or scan this site.</p>';
  renderNoticeEmpty();
  if ($('emptyScan')) $('emptyScan').onclick = () => scan();
  $('emptyDemo').onclick = () => load('demo');
}
function renderNoticeEmpty() { $('notice').className = 'site'; $('notice').textContent = 'This site: no snapshot yet.'; }

// Background scan: start the job, poll its progress ("scanned N of M"), then show.
export async function scan(resume = false) {
  const b = $('emptyScan') || $('scanBtn');
  // First scan: the "not scanned yet" box gives way to a progress box (Jarvis polish item 7).
  if (!$('empty').hidden) {
    $('empty').innerHTML = '<div class="box" role="status" aria-live="polite"><h2>Scanning this site…</h2><p id="emptyProgress">Starting…</p><p class="small">Read-only. You can switch to the demo company meanwhile.</p></div>';
  }
  const say = t => {
    if (S.dataset === 'demo') { S.bgNote = `This site, in the background: ${t}`; renderNotice(); }
    else { $('notice').className = 'site'; $('notice').textContent = t; }
    if ($('emptyProgress')) $('emptyProgress').textContent = t;
  };
  if (b) b.disabled = true;
  if (!resume) {
    const r = await invoke('scan').catch(e => ({ ok: false, error: String(e) }));
    if (!r.ok) { if (b) b.disabled = false; say(`Scan failed: ${r.error}`); return false; }
  }
  let fails = 0;
  for (;;) {
    const s = await invoke('scanStep').catch(() => null);
    const j = s?.job;
    if (!j) { if (++fails > 5) { say(`Scan stopped: the app did not answer. Press ${$('scanBtn').textContent} to resume.`); if (b) b.disabled = false; return false; } continue; }
    if (j.status === 'failed') { if (b) b.disabled = false; say(`Scan failed: ${j.error}`); return false; }
    if (j.status === 'done') break;
    say(scanProgressText(j, resume && j.startedAt ? new Date(j.startedAt).toLocaleString() : null));
    if (S.dataset === 'demo') { /* the demo stays usable meanwhile */ }
  }
  if (b) b.disabled = false;
  // Never switch away from the demo company on its own: a finished scan only reloads "This site" if it is open.
  if (afterScanView(S.dataset) === 'load-site') { say('Scan finished.'); await load('site'); }
  else { S.bgNote = 'This site: scan finished. Press "This site" to see it.'; renderNotice(); }
  return true;
}

function wireUi() {
  $('dsDemo').onclick = () => load('demo');
  $('dsSite').onclick = () => load('site');
  $('scanBtn').onclick = () => scan();
  $('seedBtn').onclick = () => openSeed();
  $('agentBtn').onclick = () => askAgent();
  $('aboutBtn').onclick = () => openAbout();
  $('play').onclick = () => (S.playing ? stopPlay() : play(S.day >= S.maxDay));
  $('day').oninput = e => { stopPlay(); setDay(+e.target.value); };
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('modal').hidden) $('modal').hidden = true; else if (S.play) endPlay(); else if (S.result) clearScenario(); } });
  $('replay').onclick = () => { if (S.playRemove) runScenario(S.playRemove, { play: true }); };
}

export function modal(html) { $('modalCard').className = 'card'; $('modalCard').innerHTML = html; $('modal').hidden = false; return $('modalCard'); }
export function closeModal() { $('modal').hidden = true; }
export { esc };

requestAnimationFrame(loop);
boot();
