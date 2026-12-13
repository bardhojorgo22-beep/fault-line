// The org map: layout, camera fit, drawing and label placement. No DOM access here (the page passes the canvas
// context, its size and the screen boxes labels must avoid), so the same code runs in the page, in the perf harness
// (perf.html, not shipped) and in unit tests. Colours come from the design tokens (tokens.js), never literals.
import { forceSimulation, forceLink, forceManyBody, forceX, forceY, forceCollide } from 'd3-force';
import { itemKnowledge } from '../../../src/engine/index.js';
import { alpha } from './tokens.js';

export const REVEAL_STEP_MS = 380; // the cascade reaches one more hop every 380 ms
export const REVEAL_EASE_MS = 450; // an affected node grows into place over 450 ms
const TAU = 6.2832;

export const easeOutCubic = t => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
export function depthOf(row) { return Math.max(1, (row.reasons?.[0]?.path?.length || 2) - 1); }
export function revealDelay(row, stepMs = REVEAL_STEP_MS) { return (depthOf(row) - 1) * stepMs; }
export function missed(row, day) { return !!row.atRisk && row.slipsOnDay != null && row.slipsOnDay <= day; }

// Team anchors sit on an ellipse shaped like the panel, so the map fills a wide panel instead of a circle in its middle.
export function anchorsFor(nTeams, aspect) {
  const a = Math.min(3.4, Math.max(1, aspect || 1));
  const ry = 170, rx = ry * a;
  return i => (i < 0 ? { x: 0, y: 0 } : { x: Math.cos((i / nTeams) * TAU) * rx, y: Math.sin((i / nTeams) * TAU) * ry });
}

export function buildLayout(g, { exposure, idx, T, aspect = 1.6, reducedMotion = false, isFormer = () => false }) {
  const teamIdx = new Map((g.teams || []).map((t, i) => [t.id, i]));
  const teamOf = p => (p?.teamId && teamIdx.has(p.teamId) ? teamIdx.get(p.teamId) : -1);
  const nT = Math.max(1, (g.teams || []).length);
  const anchor = anchorsFor(nT, aspect);
  const people = new Map(g.people.map(p => [p.id, p]));
  const sole = new Set([...exposure.values()].flatMap(p => p.soleItems));
  const nodes = [];
  for (const p of g.people) {
    const ex = exposure.get(p.id);
    const ti = teamOf(p);
    nodes.push({ id: p.id, kind: 'person', r: 5.5 + Math.sqrt(ex?.soleCriticality || 0) * 1.7, team: ti, color: ti < 0 ? T.person : T.teams[ti % T.teams.length], name: p.name, former: isFormer(p), a: anchor(ti) });
  }
  for (const w of g.workItems) {
    const ti = teamOf(people.get(itemKnowledge(idx, w.id).topPersonId));
    nodes.push({ id: w.id, kind: 'work', r: w.status === 'done' ? 2.2 : 3.2, team: ti, done: w.status === 'done', sole: sole.has(w.id), name: w.key, a: anchor(ti) });
  }
  for (const d of g.docs) {
    const ti = teamOf(people.get(itemKnowledge(idx, d.id).topPersonId));
    nodes.push({ id: d.id, kind: 'doc', r: 3.4, team: ti, sole: sole.has(d.id), name: d.title, a: anchor(ti) });
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  const links = g.edges.filter(e => byId.has(e.from) && byId.has(e.to)).map(e => ({ source: e.from, target: e.to, type: e.type, id: e.id }));
  // Deterministic start positions (seeded spiral around each team anchor): same data => same picture.
  nodes.forEach((n, i) => { const t = i * 2.399963; const rr = 6 * Math.sqrt(i + 1); n.x = n.a.x + Math.cos(t) * rr * 0.6; n.y = n.a.y + Math.sin(t) * rr * 0.6; });
  const sim = forceSimulation(nodes)
    .force('link', forceLink(links).id(d => d.id).distance(l => (l.type === 'blocks' || l.type === 'depends_on' ? 28 : 20)).strength(0.3))
    .force('charge', forceManyBody().strength(n => (n.kind === 'person' ? -110 : -16)).distanceMax(280))
    .force('x', forceX(n => n.a.x).strength(n => (n.kind === 'person' ? 0.07 : 0.03)))
    .force('y', forceY(n => n.a.y).strength(n => (n.kind === 'person' ? 0.07 : 0.03)))
    .force('collide', forceCollide(n => n.r + 2))
    .alphaDecay(0.035).stop();
  const t0 = Date.now();
  for (let i = 0; i < (reducedMotion ? 300 : 120); i++) sim.tick(); // most of the layout before the first frame
  if (reducedMotion) sim.alpha(0); // reduced motion: the map does not drift into place
  return { nodes, links, byId, sim, nTeams: nT, aspect, layoutMs: Date.now() - t0 };
}

// The panel changed shape (e.g. the Rovo panel opened): move the team anchors and let the layout settle again.
export function reshape(layout, aspect, reducedMotion = false) {
  const anchor = anchorsFor(layout.nTeams, aspect);
  for (const n of layout.nodes) n.a = anchor(n.team);
  layout.sim.force('x').x(n => n.a.x);
  layout.sim.force('y').y(n => n.a.y);
  layout.aspect = aspect;
  if (reducedMotion) { layout.sim.alpha(1); for (let i = 0; i < 300; i++) layout.sim.tick(); layout.sim.alpha(0); } else layout.sim.alpha(0.6);
}

// Zoom to fit the free area of the panel: margins on the sides, room for the headline/legend on top (reserve.top),
// the scrubber at the bottom (reserve.bottom) and a person label above the topmost node (labelPx).
// Positions may stretch more along x than y (at most MAX_STRETCH), so the map fills a wide panel; node sizes use the
// smaller scale k, so circles stay round and nothing grows when the panel is wide.
export const MAX_STRETCH = 2.6;
export function fitCamera(nodes, W, H, reserve = {}, { margin = 24, labelPx = 16, maxK = 3, maxStretch = MAX_STRETCH } = {}) {
  if (!nodes.length || !W || !H) return { k: 1, kx: 1, ky: 1, x: 0, y: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const top = (reserve.top || 0) + labelPx + 6, bottom = (reserve.bottom || 0) + 10;
  const aw = Math.max(40, W - 2 * margin), ah = Math.max(40, H - top - bottom);
  const rmax = nodes.reduce((m, n) => Math.max(m, n.r), 0);
  // Node radii scale with k too, so the extent in pixels is (span + 2 * rmax) * scale.
  let kx = aw / ((x1 - x0) + 2 * rmax || 1), ky = ah / ((y1 - y0) + 2 * rmax || 1);
  kx = Math.max(0.05, kx); ky = Math.max(0.05, ky);
  if (kx > ky * maxStretch) kx = ky * maxStretch;
  if (ky > kx * 1.25) ky = kx * 1.25;
  let k = Math.min(kx, ky);
  if (k > maxK) { kx *= maxK / k; ky *= maxK / k; k = maxK; }
  return { k, kx, ky, x: margin + aw / 2 - ((x0 + x1) / 2) * kx, y: top + ah / 2 - ((y0 + y1) / 2) * ky };
}

const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// Label placement in SCREEN pixels: each candidate (most important first) tries above, below, right, then left of its
// node; a spot is taken only if it overlaps no label already placed, no other person node and no avoid box (headline,
// legend, scrubber) and stays inside the panel. Labels that fit nowhere are skipped (they show on hover).
export function placeLabels(cands, { W, H, avoid = [], nodeBoxes = [], gap = 4, pad = 2 }) {
  const placed = [], out = [];
  for (const c of cands) {
    const { sx, sy, sr, w, h } = c;
    const spots = [
      [sx - w / 2, sy - sr - gap - h], [sx - w / 2, sy + sr + gap], [sx + sr + gap, sy - h / 2], [sx - sr - gap - w, sy - h / 2],
    ];
    for (const [x, y] of spots) {
      const box = [x - pad, y - pad, x + w + pad, y + h + pad];
      if (box[0] < 0 || box[1] < 0 || box[2] > W || box[3] > H) continue;
      if (placed.some(b => overlaps(box, b)) || avoid.some(b => overlaps(box, b))) continue;
      if (nodeBoxes.some(b => b.id !== c.id && overlaps(box, b.box))) continue;
      placed.push(box); out.push({ id: c.id, x, y, box }); break;
    }
  }
  return out;
}

// st: { nodes, links, result, rows, day, revealAt, selected, hover, top3:Set, cam:{k,kx,ky,x,y} }
// view: { W, H, DPR, rm (reduced motion), avoid: [[x0,y0,x1,y1] screen boxes], font }
// Everything is drawn in screen pixels: X(n), Y(n) place a node, and node sizes scale with cam.k.
export function drawMap(ctx, st, view, now, T) {
  const { k, x, y } = st.cam; const kx = st.cam.kx ?? k, ky = st.cam.ky ?? k;
  const { W, H, DPR, rm } = view;
  const X = n => x + n.x * kx, Y = n => y + n.y * ky;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const scen = !!st.result;
  const removed = new Set(st.result?.meta.scenario.removedPeople.map(p => p.id) || []);
  const pulse = rm ? 0.6 : 0.5 + 0.5 * Math.sin(now / 300);
  const rowOf = id => (scen ? st.rows.get(id) : null);
  const since = row => now - st.revealAt - revealDelay(row, st.revealStepMs ?? REVEAL_STEP_MS);
  // "Play the failure": the unavailable person fades out over fadeMs before the cascade starts (1 = fully out).
  const fade = rm || st.fadeFrom == null ? 1 : Math.min(1, Math.max(0, (now - st.fadeFrom) / (st.fadeMs || 1)));
  const shown = row => row && (rm || since(row) >= 0);
  const grow = row => (rm ? 1 : 0.35 + 0.65 * easeOutCubic(since(row) / REVEAL_EASE_MS));

  // 1. links: calm and dim; dimmer still in a scenario so the cascade stands out
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = alpha(T.link, scen ? 0.07 : 0.18);
  ctx.beginPath();
  for (const l of st.links) { ctx.moveTo(X(l.source), Y(l.source)); ctx.lineTo(X(l.target), Y(l.target)); }
  ctx.stroke();

  // 2. reason chains of revealed affected items: a soft wide glow under a crisp line
  if (scen) {
    for (const pass of [0, 1]) {
      ctx.lineWidth = pass ? 1.5 : 5;
      for (const row of st.result.affected) {
        if (!shown(row) || row.state === 'weakened') continue;
        const p = row.reasons?.[0]?.path || [];
        const c = missed(row, st.day) ? T.missed : row.state === 'stalled' ? T.stall : T.delay;
        ctx.strokeStyle = alpha(c, pass ? 0.75 : 0.12);
        ctx.beginPath();
        for (let i = 0; i < p.length - 1; i++) { const a = st.byId.get(p[i]), b = st.byId.get(p[i + 1]); if (a && b) { ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); } }
        ctx.stroke();
      }
    }
  }

  // 3. glow halos behind stalled (red, strong) and delayed (amber, softer) work, and the removed person (pulsing)
  if (scen) {
    for (const n of st.nodes) {
      const row = rowOf(n.id);
      const r = n.r * k;
      let c = null, a = 0, rr = 0;
      if (removed.has(n.id)) { c = T.stall; a = (0.35 + 0.3 * pulse) * fade; rr = r * (3.2 + 1.2 * pulse); }
      else if (shown(row) && row.state === 'stalled') { c = T.stall; a = 0.5; rr = r * 3.4 * grow(row); }
      else if (shown(row) && row.state === 'delayed') { c = T.delay; a = 0.3; rr = r * 2.8 * grow(row); }
      if (!c) continue;
      const g = ctx.createRadialGradient(X(n), Y(n), r * 0.5, X(n), Y(n), rr);
      g.addColorStop(0, alpha(c, a)); g.addColorStop(1, alpha(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(n), Y(n), rr, 0, TAU); ctx.fill();
    }
  }

  // 4. nodes. Healthy work is calm and dim; in a scenario everything unaffected fades back.
  for (const n of st.nodes) {
    const row = rowOf(n.id);
    const show = shown(row);
    const r = (show && row.state !== 'weakened' ? n.r * grow(row) * 1.15 : n.r) * k;
    const nx = X(n), ny = Y(n);
    let fill;
    if (n.kind === 'person') fill = removed.has(n.id) ? T.removed : scen ? alpha(n.color, 0.55) : n.color;
    else if (show) fill = missed(row, st.day) ? T.missed : T.state[row.state];
    else if (scen) fill = alpha(n.kind === 'doc' ? T.page : T.work, 0.22);
    else fill = n.sole ? T.delay : alpha(n.kind === 'doc' ? T.page : n.done ? T.done : T.work, 0.75);
    if (n.kind === 'person' && !scen) { ctx.shadowColor = alpha(T.bg, 0.9); ctx.shadowBlur = 6; ctx.shadowOffsetY = 1.5; } // soft depth
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (n.kind === 'doc') { const d = r * 1.1; ctx.moveTo(nx, ny - d); ctx.lineTo(nx + d, ny); ctx.lineTo(nx, ny + d); ctx.lineTo(nx - d, ny); ctx.closePath(); }
    else ctx.arc(nx, ny, r, 0, TAU);
    ctx.fill();
    if (removed.has(n.id) && fade < 1) { ctx.fillStyle = alpha(n.color, 1 - fade); ctx.beginPath(); ctx.arc(nx, ny, r, 0, TAU); ctx.fill(); } // still fading out
    if (n.kind === 'person' && !scen) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    // Shape, not only colour: stalled = ring (dark centre), weakened = hollow, misses due date = outer ring, removed = x.
    if (show && row.state === 'stalled') { ctx.fillStyle = T.bg; ctx.beginPath(); ctx.arc(nx, ny, r * 0.45, 0, TAU); ctx.fill(); }
    if (show && row.state === 'weakened') { ctx.fillStyle = T.bg; ctx.beginPath(); ctx.arc(nx, ny, r * 0.6, 0, TAU); ctx.fill(); }
    if (show && !rm && since(row) < 700 && row.state !== 'weakened') { // ripple when the cascade reaches it
      const t = since(row) / 700;
      ctx.strokeStyle = alpha(row.state === 'stalled' ? T.stall : T.delay, 1 - t); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(nx, ny, r + 2 + easeOutCubic(t) * 16 * k, 0, TAU); ctx.stroke();
    }
    if (show && missed(row, st.day)) { ctx.strokeStyle = alpha(T.missed, 0.95); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(nx, ny, r + 2.8 * Math.max(1, k * 0.8), 0, TAU); ctx.stroke(); }
    if (!scen && st.top3.has(n.id)) { ctx.strokeStyle = alpha(T.stall, 0.35 + 0.5 * pulse); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(nx, ny, r + (3 + 4 * pulse) * Math.max(1, k * 0.8), 0, TAU); ctx.stroke(); }
    if (removed.has(n.id)) {
      ctx.strokeStyle = alpha(T.stall, (0.5 + 0.4 * pulse) * fade); ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(nx, ny, r + (4 + 3 * pulse) * Math.max(1, k * 0.8), 0, TAU); ctx.stroke();
      ctx.strokeStyle = fade < 1 ? alpha(T.stall, fade) : T.stall; ctx.lineWidth = 2.2; const d = r * 0.8;
      ctx.beginPath(); ctx.moveTo(nx - d, ny - d); ctx.lineTo(nx + d, ny + d); ctx.moveTo(nx + d, ny - d); ctx.lineTo(nx - d, ny + d); ctx.stroke();
    }
    if (st.selected === n.id || st.hover === n) { ctx.strokeStyle = T.white; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(nx, ny, r + 2.5, 0, TAU); ctx.stroke(); }
  }

  // 5. person labels (constant size whatever the zoom), with a dark halo for contrast
  const toS = n => ({ sx: X(n), sy: Y(n), sr: n.r * k });
  const prio = n => (st.hover === n || st.selected === n.id ? 4 : removed.has(n.id) ? 3 : st.top3.has(n.id) ? 2 : 0) * 100 + n.r;
  const people = st.nodes.filter(n => n.kind === 'person');
  const nodeBoxes = people.map(n => { const q = toS(n); return { id: n.id, box: [q.sx - q.sr, q.sy - q.sr, q.sx + q.sr, q.sy + q.sr] }; });
  const cands = people.filter(n => !n.former && (n.r * k >= 6 || k > 1.5 || removed.has(n.id) || st.top3.has(n.id) || st.hover === n))
    .sort((a, b) => prio(b) - prio(a))
    .map(n => {
      const big = removed.has(n.id) || st.top3.has(n.id) || st.hover === n;
      ctx.font = `${big ? '600 12px' : '11px'} ${view.font}`;
      return { id: n.id, n, big, ...toS(n), w: ctx.measureText(n.name).width, h: big ? 13 : 12 };
    });
  const spots = placeLabels(cands, { W, H, avoid: view.avoid || [], nodeBoxes });
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
  const byIdC = new Map(cands.map(c => [c.id, c]));
  for (const p of spots) {
    const c = byIdC.get(p.id);
    ctx.font = `${c.big ? '600 12px' : '11px'} ${view.font}`;
    ctx.lineWidth = 3; ctx.strokeStyle = alpha(T.bg, 0.85); ctx.strokeText(c.n.name, p.x, p.y);
    ctx.fillStyle = removed.has(c.id) ? T.removedLabel : alpha(T.label, scen && !removed.has(c.id) ? 0.7 : 0.92);
    ctx.fillText(c.n.name, p.x, p.y);
  }
  return { labelsShown: spots.length, labelCandidates: cands.length, labelBoxes: spots.map(p => p.box) };
}
