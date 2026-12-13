// Local perf harness (perf.html; vite builds only index.html, so this is not shipped). It runs the REAL map code on
// the demo company or on N copies of it, in a canvas the size of the map panel at a 1216 px app width, and measures
// frame intervals and draw time while the layout settles (overview) and while a cascade plays (scenario).
import './style.css';
import { generateDemoCompany, indexGraph, resolveConfig, computeCriticality, personExposure, simulate } from '../../../src/engine/index.js';
import { tokens } from './tokens.js';
import { buildLayout, fitCamera, drawMap } from './mapview.js';
import { playPlan, counterAt } from './play.js';
import { splitSummary, drawSplit } from './split.js';

const q = new URLSearchParams(location.search);
const copies = Math.max(1, +(q.get('copies') || 1));
const W = +(q.get('w') || 856), H = +(q.get('h') || 320);
// the before/after view at a 1216 px app width: two canvases of about 523 x 310
const SW = +(q.get('sw') || 523), SH = +(q.get('sh') || 310);

function replicate(g, n) {
  if (n === 1) return g;
  const out = { ...g, people: [], teams: [], vendors: [], workItems: [], docs: [], edges: [] };
  for (let c = 0; c < n; c++) {
    const s = id => (id == null ? id : `${id}~${c}`);
    out.people.push(...g.people.map(p => ({ ...p, id: s(p.id), teamId: s(p.teamId), vendorId: s(p.vendorId), name: c ? `${p.name} ${c + 1}` : p.name })));
    out.teams.push(...g.teams.map(t => ({ ...t, id: s(t.id), name: `${t.name} ${c + 1}` })));
    out.vendors.push(...(g.vendors || []).map(v => ({ ...v, id: s(v.id) })));
    out.workItems.push(...g.workItems.map(w => ({ ...w, id: s(w.id), key: `${w.key}-${c + 1}` })));
    out.docs.push(...g.docs.map(d => ({ ...d, id: s(d.id) })));
    out.edges.push(...g.edges.map(e => ({ ...e, id: s(e.id), from: s(e.from), to: s(e.to) })));
  }
  return out;
}

const canvas = document.getElementById('map');
const DPR = window.devicePixelRatio || 1;
canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
const ctx = canvas.getContext('2d');
const T = tokens();
const graph = replicate(generateDemoCompany(), copies);
const cfg = resolveConfig();
let t0 = performance.now();
const idx = indexGraph(graph, cfg);
const crit = computeCriticality(idx);
const expo = personExposure(idx, crit);
const exposure = new Map(expo.map(p => [p.personId, p]));
const analysisMs = Math.round(performance.now() - t0);
const L = buildLayout(graph, { exposure, idx, T, aspect: W / (H - 30) });
const nodes = L.nodes.length, links = L.links.length;
const top = [...expo].sort((a, b) => b.soleCriticality - a.soleCriticality)[0];
const st = { nodes: L.nodes, links: L.links, byId: L.byId, result: null, rows: new Map(), day: 0, revealAt: 0, selected: null, hover: null, top3: new Set([top.personId]), cam: { k: 1, x: 0, y: 0 } };
const view = { W, H, DPR, rm: false, avoid: [[10, 8, W - 10, 30]], font: T.font };

const phases = { overview: { iv: [], draw: [] }, cascade: { iv: [], draw: [] }, split: { iv: [], draw: [] } };
const scv = [document.getElementById('sl'), document.getElementById('sr')];
for (const c of scv) { c.style.width = `${SW}px`; c.style.height = `${SH}px`; }
let sum = null, splitStart = 0;
let phase = 'overview', last = 0, simulateMs = 0, plan = null, playStart = 0, finalCounter = null;
const start = performance.now();
function frame(now) {
  if (L.sim.alpha() > L.sim.alphaMin()) { L.sim.tick(); st.cam = fitCamera(L.nodes, W, H, { top: 30 }); }
  if (phase === 'cascade') { const c = counterAt(st.result, plan, now - playStart); st.day = c.day; document.title = `${c.stalled}/${c.delayed}/${c.missed}`; finalCounter = c; }
  const d0 = performance.now();
  drawMap(ctx, st, view, now, T);
  if (phase === 'split') drawSplit(scv, st, sum, now, now - splitStart, false); // the main map keeps drawing under it, as on the page
  const dm = performance.now() - d0;
  if (last) { phases[phase].iv.push(now - last); phases[phase].draw.push(dm); }
  last = now;
  const el = now - start;
  if (phase === 'overview' && el > 5000) { // run the cascade for the top person, as a click would
    t0 = performance.now();
    st.result = simulate(graph, { remove: { type: 'person', id: top.personId }, config: cfg });
    simulateMs = Math.round(performance.now() - t0);
    st.rows = new Map(st.result.affected.map(r => [r.id, r]));
    // the same timeline as "Play the failure" on the page (play.js)
    plan = playPlan(st.result, cfg.horizonDays); playStart = performance.now();
    st.fadeFrom = playStart; st.fadeMs = plan.fadeMs; st.revealAt = playStart + plan.fadeMs; st.revealStepMs = plan.stepMs; st.day = 0;
    phase = 'cascade'; last = 0;
  }
  if (phase === 'cascade' && el > 13000) { sum = splitSummary(st.result, st.links); splitStart = performance.now(); phase = 'split'; last = 0; }
  if (phase === 'split' && el > 19000) return finish();
  requestAnimationFrame(frame);
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return +(s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0).toFixed(1); };
const stats = ({ iv, draw }) => ({ frames: iv.length, avgFps: +(1000 / (iv.reduce((a, b) => a + b, 0) / iv.length)).toFixed(1), p95FrameMs: pct(iv, 0.95), worstFrameMs: +Math.max(...iv).toFixed(1), drawMsP50: pct(draw, 0.5), drawMsP95: pct(draw, 0.95), drawMsMax: +Math.max(...draw).toFixed(1) });
function finish() {
  const out = { copies, nodes, links, panel: `${W}x${H}@${DPR}`, analysisMs, layoutMs: L.layoutMs, simulateMs, affected: st.result.affected.length, playMs: plan.totalMs, finalCounter, summary: { stalled: st.result.summary.stalled, delayed: st.result.summary.delayed, atRisk: st.result.summary.atRisk },
    overview: stats(phases.overview), cascade: stats(phases.cascade), split: { ...stats(phases.split), panels: `2 x ${SW}x${SH}`, lost: sum.lost.length }, ua: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] };
  window.__perf = out;
  document.getElementById('out').textContent = JSON.stringify(out, null, 1);
}
requestAnimationFrame(frame);
