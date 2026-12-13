// Fault Line: org x-ray (landing), cascade animation, time scrubber, explain panel, preset scenarios.
// The engine runs HERE, in the browser, on the graph the resolver returns. That graph is already filtered to what
// the signed-in user may see (server side), so nothing here can show more than the user can open.
import './style.css';
import { invoke, rovo } from '@forge/bridge';
import { forceSimulation, forceLink, forceManyBody, forceX, forceY, forceCollide } from 'd3-force';
import { simulate, indexGraph, resolveConfig, computeCriticality, resilience, personExposure, itemKnowledge, backupCandidates, ORG_NAME, scenarioHeadline, SCORE_HELP, briefing, PLAIN } from '../../../src/engine/index.js';
import { scanProgressText, afterScanView } from '../../../src/engine/scanprogress.js';
import { openSeed } from './seed.js';
import { openAbout } from './about.js';
import { renderHeal } from './heal.js';
import { onActivate } from './a11y.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TEAM_COLORS = ['#6aa7ff', '#4fd1a5', '#f6c560', '#c792ea', '#ff8f7a', '#7fdbff', '#a3d977', '#f78fb3'];
const STATE_COLOR = { stalled: '#ff5d5d', delayed: '#ffb547', weakened: '#e9d66b', 'orphaned-doc': '#b48cff' };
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
  const b = await invoke('bootstrap').catch(() => null);
  S.dataset = b?.settings?.dataset === 'site' ? 'site' : 'demo';
  rovo.isEnabled().then(v => { S.rovo = !!v; S.rovoChecked = true; $('agentBtn').hidden = !v; }).catch(() => {});
  wireUi();
  await load(S.dataset);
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

export async function load(dataset) {
  S.dataset = dataset;
  if (dataset === 'site') S.bgNote = null;
  $('dsDemo').setAttribute('aria-checked', String(dataset === 'demo'));
  $('dsSite').setAttribute('aria-checked', String(dataset === 'site'));
  $('scanBtn').hidden = dataset !== 'site';
  invoke('setDataset', { dataset }).catch(() => {});
  clearScenario(false);
  $('side').innerHTML = '<p class="small">Loading…</p>';
  const r = await invoke('graph', { dataset }).catch(e => ({ ok: false, error: String(e) }));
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
}

const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
function renderBriefing() {
  const el = $('briefing');
  const b = S.brief;
  if (!S.graph || S.result || !b) { el.hidden = true; return; }
  const rows = b.rows.map((r, i) => {
    const former = r.type === 'person' && isFormer(peopleOf(r.id));
    const label = r.type === 'person' ? r.label : `${capFirst(r.label)} (whole ${r.type})`;
    return `<li data-b="${i}" tabindex="0" role="button" class="${r.type === 'person' ? '' : 'group'}" aria-label="${esc(`${label}: ${r.affected} ${PLAIN.affected}; ${r.line}. Press to see it on the map.`)}">
      <span class="n">${esc(label)}${former ? ' <span class="small">(left the site)</span>' : ''}</span>
      <div class="bar" aria-hidden="true"><i class="w${r.bar}"></i></div>
      <span class="small aff">${r.affected} ${PLAIN.affected}</span>
      <span class="small line">${esc(r.line)}</span></li>`;
  }).join('');
  el.innerHTML = `<div>
      <h2>Briefing</h2>
      <p class="story">${esc(b.story)}</p>
      <p class="why">${esc(b.why)}</p>
      <p class="res"><b>Resilience ${S.res.score}/100</b> · ${esc(PLAIN.resilience)}</p>
    </div>
    <div>
      <h2>Who your team can least afford to lose</h2>
      ${rows ? `<ul class="list brank">${rows}</ul><p class="small">Ranked by how much critical work stalls or slips (the bar). Press a row to play it on the map below.</p>` : '<p class="small">Nobody\'s absence stalls or delays any work item.</p>'}
    </div>`;
  el.hidden = false;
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
  const topTeam = groups.filter(g => g.type === 'team').sort((a, b) => b.s.impactScore - a.s.impactScore)[0];
  S.presets = [
    ...(S.ranked[0] ? [{ type: 'person', id: S.ranked[0].p.id, label: `${S.ranked[0].p.name} is out tomorrow`, s: S.ranked[0].s, hint: 'highest single-person impact' }] : []),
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
  const text = S.result ? scenarioHeadline(S.result) : (S.brief?.top ? null : S.heroOverview);
  el.textContent = text || '';
  el.hidden = !text;
}

// ---------------------------------------------------------------- map
const canvas = $('map');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  const r = canvas.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1; W = r.width; H = r.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
new ResizeObserver(() => { resize(); if (!S.userMoved) fit(); }).observe(canvas);

function buildMap() {
  const g = S.graph;
  const teamIdx = new Map((g.teams || []).map((t, i) => [t.id, i]));
  const teamOf = p => (p?.teamId && teamIdx.has(p.teamId) ? teamIdx.get(p.teamId) : -1);
  const nT = Math.max(1, (g.teams || []).length);
  const anchor = i => (i < 0 ? { x: 0, y: 0 } : { x: Math.cos((i / nT) * 2 * Math.PI) * 260, y: Math.sin((i / nT) * 2 * Math.PI) * 190 });
  const people = new Map(g.people.map(p => [p.id, p]));
  const sole = new Set([...S.exposure.values()].flatMap(p => p.soleItems));
  const nodes = [];
  for (const p of g.people) {
    const ex = S.exposure.get(p.id);
    const ti = teamOf(p);
    nodes.push({ id: p.id, kind: 'person', r: 4.5 + Math.sqrt(ex?.soleCriticality || 0) * 1.5, team: ti, color: ti < 0 ? '#8fb3d9' : TEAM_COLORS[ti % TEAM_COLORS.length], name: p.name, former: isFormer(p), a: anchor(ti) });
  }
  for (const w of g.workItems) {
    const top = itemKnowledge(S.idx, w.id).topPersonId;
    const ti = teamOf(people.get(top));
    nodes.push({ id: w.id, kind: 'work', r: w.status === 'done' ? 2 : 2.8, team: ti, done: w.status === 'done', sole: sole.has(w.id), name: w.key, a: anchor(ti) });
  }
  for (const d of g.docs) {
    const top = itemKnowledge(S.idx, d.id).topPersonId;
    const ti = teamOf(people.get(top));
    nodes.push({ id: d.id, kind: 'doc', r: 3, team: ti, sole: sole.has(d.id), name: d.title, a: anchor(ti) });
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  const links = g.edges.filter(e => byId.has(e.from) && byId.has(e.to)).map(e => ({ source: e.from, target: e.to, type: e.type, id: e.id }));
  S.nodes = nodes; S.links = links; S.byId = byId; S.userMoved = false;
  // Deterministic start positions (seeded spiral around each team anchor): same data => same picture.
  nodes.forEach((n, i) => { const t = i * 2.399963; const rr = 6 * Math.sqrt(i + 1); n.x = n.a.x + Math.cos(t) * rr * 0.6; n.y = n.a.y + Math.sin(t) * rr * 0.6; });
  if (S.sim) S.sim.stop();
  S.sim = forceSimulation(nodes)
    .force('link', forceLink(links).id(d => d.id).distance(l => (l.type === 'blocks' || l.type === 'depends_on' ? 26 : 18)).strength(0.35))
    .force('charge', forceManyBody().strength(n => (n.kind === 'person' ? -90 : -14)).distanceMax(260))
    .force('x', forceX(n => n.a.x).strength(n => (n.kind === 'person' ? 0.07 : 0.03)))
    .force('y', forceY(n => n.a.y).strength(n => (n.kind === 'person' ? 0.07 : 0.03)))
    .force('collide', forceCollide(n => n.r + 1.5))
    .alphaDecay(0.035).stop();
  const t0 = performance.now();
  for (let i = 0; i < (RM.matches ? 300 : 120); i++) S.sim.tick(); // most of the layout before the first frame
  if (RM.matches) S.sim.alpha(0); // reduced motion: the map does not drift into place
  S.layoutMs = Math.round(performance.now() - t0);
  resize(); fit();
}

function fit() {
  if (!S.nodes.length || !W) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of S.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const k = Math.min((W - 40) / (x1 - x0 || 1), (H - 90) / (y1 - y0 || 1), 2.2);
  S.cam = { k, x: W / 2 - ((x0 + x1) / 2) * k, y: (H - 30) / 2 - ((y0 + y1) / 2) * k };
}

function rowFor(id) { return S.result ? S.rows.get(id) : null; }
function depthOf(row) { return Math.max(1, (row.reasons?.[0]?.path?.length || 2) - 1); }
function revealed(row, now) { return RM.matches || now - S.revealAt >= (depthOf(row) - 1) * 380; }
function missed(row) { return row.atRisk && row.slipsOnDay != null && row.slipsOnDay <= S.day; }

function draw(now) {
  const { k, x, y } = S.cam;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(DPR * k, 0, 0, DPR * k, DPR * x, DPR * y);
  const removed = new Set(S.result?.meta.scenario.removedPeople.map(p => p.id) || []);
  const pulse = RM.matches ? 0.6 : 0.5 + 0.5 * Math.sin(now / 260);
  // links
  ctx.lineWidth = 0.7 / Math.max(k, 0.6);
  ctx.strokeStyle = S.result ? 'rgba(110,135,165,0.10)' : 'rgba(110,135,165,0.20)';
  ctx.beginPath();
  for (const l of S.links) { ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); }
  ctx.stroke();
  // reason chains of revealed affected items
  if (S.result) {
    ctx.lineWidth = 1.6 / Math.max(k, 0.6);
    for (const row of S.result.affected) {
      if (!revealed(row, now)) continue;
      const p = row.reasons?.[0]?.path || [];
      ctx.strokeStyle = missed(row) ? 'rgba(255,46,99,0.85)' : row.state === 'stalled' ? 'rgba(255,93,93,0.6)' : row.state === 'weakened' ? 'rgba(233,214,107,0.25)' : 'rgba(255,181,71,0.5)';
      ctx.beginPath();
      for (let i = 0; i < p.length - 1; i++) { const a = S.byId.get(p[i]), b = S.byId.get(p[i + 1]); if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } }
      ctx.stroke();
    }
  }
  // nodes
  const top3 = new Set((S.ranked || []).slice(0, 3).map(r => r.p.id));
  for (const n of S.nodes) {
    const row = rowFor(n.id);
    const show = row && revealed(row, now);
    let fill;
    if (n.kind === 'person') fill = removed.has(n.id) ? '#3a4656' : n.color;
    else if (show) fill = missed(row) ? '#ff2e63' : STATE_COLOR[row.state];
    else if (S.result) fill = n.kind === 'doc' ? 'rgba(90,168,155,0.35)' : 'rgba(93,120,148,0.35)';
    else fill = n.sole ? '#ffb547' : n.kind === 'doc' ? '#5aa89b' : n.done ? '#3b4b5c' : '#5d7894';
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (n.kind === 'doc') { const r = n.r * 1.1; ctx.moveTo(n.x, n.y - r); ctx.lineTo(n.x + r, n.y); ctx.lineTo(n.x, n.y + r); ctx.lineTo(n.x - r, n.y); ctx.closePath(); }
    else ctx.arc(n.x, n.y, n.r, 0, 6.2832);
    ctx.fill();
    // Shape, not only colour: stalled = dark centre, weakened = hollow (outline only).
    if (show && row.state === 'stalled') { ctx.fillStyle = '#0c1117'; ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.45, 0, 6.2832); ctx.fill(); }
    if (show && row.state === 'weakened') { ctx.fillStyle = '#0c1117'; ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.6, 0, 6.2832); ctx.fill(); }
    if (show && !RM.matches && now - S.revealAt - (depthOf(row) - 1) * 380 < 700) { // ripple when the cascade reaches it
      const t = (now - S.revealAt - (depthOf(row) - 1) * 380) / 700;
      ctx.strokeStyle = `rgba(255,120,120,${1 - t})`; ctx.lineWidth = 1.2 / k;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 2 + t * 14, 0, 6.2832); ctx.stroke();
    }
    if (show && missed(row)) { ctx.strokeStyle = 'rgba(255,46,99,0.9)'; ctx.lineWidth = 1 / k; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 2.5, 0, 6.2832); ctx.stroke(); }
    if (!S.result && top3.has(n.id)) { ctx.strokeStyle = `rgba(255,93,93,${0.35 + 0.5 * pulse})`; ctx.lineWidth = 1.4 / k; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 3 + 4 * pulse, 0, 6.2832); ctx.stroke(); }
    if (removed.has(n.id)) { ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 1.6 / k; const r = n.r * 0.8; ctx.beginPath(); ctx.moveTo(n.x - r, n.y - r); ctx.lineTo(n.x + r, n.y + r); ctx.moveTo(n.x + r, n.y - r); ctx.lineTo(n.x - r, n.y + r); ctx.stroke(); }
    if (S.selected === n.id || S.hover === n) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2 / k; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 2, 0, 6.2832); ctx.stroke(); }
  }
  // person labels: most important first, and a label is skipped if it would overlap one already drawn
  // (the rest show on hover). "Former user" nodes get no label; their tooltip explains them.
  ctx.font = `${11 / k}px -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'center';
  const prio = n => (S.hover === n || S.selected === n.id ? 4 : removed.has(n.id) ? 3 : top3.has(n.id) ? 2 : 0) * 100 + n.r;
  const cands = S.nodes.filter(n => n.kind === 'person' && !n.former
    && (n.r >= 7 || k > 1.5 || removed.has(n.id) || top3.has(n.id) || S.hover === n)).sort((a, b) => prio(b) - prio(a));
  const placed = [];
  const pad = 2 / k, h = 12 / k;
  for (const n of cands) {
    const w = ctx.measureText(n.name).width;
    const base = n.y - n.r - 4 / k;
    const box = [n.x - w / 2 - pad, base - h - pad, n.x + w / 2 + pad, base + pad];
    if (placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    placed.push(box);
    ctx.fillStyle = removed.has(n.id) ? '#ff9b9b' : 'rgba(225,235,245,0.85)';
    ctx.fillText(n.name, n.x, base);
  }
  S.labelsShown = placed.length;
}

function loop(now) {
  if (S.sim && S.sim.alpha() > S.sim.alphaMin()) { S.sim.tick(); if (!S.userMoved) fit(); }
  if (S.graph) { const d0 = performance.now(); draw(now); S.lastDrawMs = performance.now() - d0; }
  else if (W) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); } // no data: no stale map
  if (S.frameHook) S.frameHook(now);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- interaction
function worldAt(ev) { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left - S.cam.x) / S.cam.k, y: (ev.clientY - r.top - S.cam.y) / S.cam.k }; }
function nodeAt(ev) { if (!S.sim) return null; const p = worldAt(ev); return S.sim.find(p.x, p.y, 12 / S.cam.k + 4) || null; }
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
  const k = Math.min(6, Math.max(0.3, S.cam.k * f));
  S.cam.x = mx - ((mx - S.cam.x) * k) / S.cam.k; S.cam.y = my - ((my - S.cam.y) * k) / S.cam.k; S.cam.k = k; S.userMoved = true;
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
export function runScenario(remove) {
  const t0 = performance.now();
  S.result = simulate(S.graph, { remove, config: S.cfg });
  S.simMs = Math.round(performance.now() - t0);
  S.rows = new Map(S.result.affected.map(r => [r.id, r]));
  S.revealAt = performance.now();
  S.selected = null;
  setDay(0);
  $('scrub').hidden = false;
  // Run the scrubber to the last due-date miss (some fall after the horizon), so the counter can reach the tile's number.
  S.maxDay = Math.max(S.cfg.horizonDays, ...S.result.affected.map(a => a.slipsOnDay ?? 0));
  $('day').max = String(S.maxDay);
  renderScenario();
  renderHero();
  renderBriefing();
  if (RM.matches) setDay(S.maxDay); // reduced motion: show the end state; the scrubber still works by hand
  else play(true);
}
function clearScenario(render = true) {
  S.result = null; S.rows = new Map(); S.selected = null; stopPlay();
  $('scrub').hidden = true;
  if (render && S.graph) { renderOverview(); renderHero(); renderBriefing(); }
}
function setDay(d) {
  S.day = d; $('day').value = String(d);
  if (!S.result) return;
  const date = addDays(S.result.meta.asOf, d);
  const m = S.result.affected.filter(missed).length;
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
    el.innerHTML = `This site: snapshot scanned ${ago}. Only items you can open are shown. · <b>HEURISTIC</b> model, not a measurement.${S.graph.meta?.syntheticItems ? ' · Includes <b>SYNTHETIC</b> demo issues (fictional people).' : ''}`;
  }
}

function renderOverview() {
  const res = S.res;
  const ranked = S.ranked.slice(0, 6);
  const costs = res.topCosts.slice(0, 6);
  $('side').innerHTML = `
    <h3>Resilience</h3>
    <div class="score" title="${esc(SCORE_HELP.resilience)}"><span class="big">${res.score}</span><span class="small">/ 100</span></div>
    <p class="small help">${esc(PLAIN.resilience)}</p>
    ${S.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    <h3>Try a scenario</h3>
    <div class="presets">${S.presets.map((p, i) => `<button data-preset="${i}"><span>${esc(p.label)}</span><span class="pill" title="Scenario impact ${p.s.impactScore}/100">${p.s.stalled + p.s.delayed} ${PLAIN.affected}</span></button>`).join('') || '<p class="small">No absence stalls or delays anything.</p>'}</div>
    <h3>Hidden single points of failure</h3>
    <ul class="list">${ranked.map(r => `<li data-person="${esc(r.p.id)}" tabindex="0" role="button"${isFormer(r.p) ? ' title="A deleted or deactivated account; Atlassian hides its name."' : ''}><span class="n">${esc(r.p.name)}${isFormer(r.p) ? ' <span class="small">(left the site)</span>' : ''}</span><span><span class="pill stalled">${r.s.stalled} stall</span> <span class="pill risk">${r.s.atRisk} miss due</span></span></li>`).join('') || '<li>None found.</li>'}</ul>
    <p class="small">Ranked by simulating each person's sudden absence. Click a name, or a person on the map.</p>
    <h3>Most fragile work</h3>
    <ul class="list">${costs.map(c => `<li data-item="${esc(c.id)}" tabindex="0" role="button"><span class="n">${esc(nameOf(c.id))}</span><span class="small">${esc(c.why)}</span></li>`).join('')}</ul>
    <div id="explain"></div>
    <p class="small">${S.graph.people.length} people · ${S.graph.workItems.length} work items · ${S.graph.docs.length} pages · analysis ${S.analysisMs} ms</p>`;
  $('side').querySelectorAll('[data-preset]').forEach(b => { b.onclick = () => runScenario(S.presets[+b.dataset.preset]); });
  $('side').querySelectorAll('[data-person]').forEach(li => onActivate(li, () => runScenario({ type: 'person', id: li.dataset.person })));
  $('side').querySelectorAll('[data-item]').forEach(li => onActivate(li, () => selectItem(li.dataset.item)));
}

function renderScenario() {
  const r = S.result, s = r.summary;
  const rows = r.affected.filter(a => a.state !== 'weakened');
  $('side').innerHTML = `
    <button id="back">← Overview</button>
    <h3>Scenario</h3>
    <div><b>${esc(r.meta.scenario.label)}</b> becomes unavailable${r.meta.scenario.removedPeople.length > 1 ? ` (${r.meta.scenario.removedPeople.length} people)` : ''}.</div>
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
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('modal').hidden) $('modal').hidden = true; else if (S.result) clearScenario(); } });
}

export function modal(html) { $('modalCard').innerHTML = html; $('modal').hidden = false; return $('modalCard'); }
export function closeModal() { $('modal').hidden = true; }
export { esc };

requestAnimationFrame(loop);
boot();
