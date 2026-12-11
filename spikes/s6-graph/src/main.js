// S6 spike: 300-node force-directed graph on a 2D canvas (d3-force), with a frame-rate probe.
// Synthetic graph: 60 people, 160 issues, 80 pages; edges = person->work, issue<->issue links, page->issue.
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } from 'd3-force';

const N_PEOPLE = 60, N_ISSUES = 160, N_PAGES = 80;
let seed = 42; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); // deterministic

const nodes = [];
for (let i = 0; i < N_PEOPLE; i++) nodes.push({ id: `p${i}`, kind: 'person' });
for (let i = 0; i < N_ISSUES; i++) nodes.push({ id: `i${i}`, kind: 'issue' });
for (let i = 0; i < N_PAGES; i++) nodes.push({ id: `d${i}`, kind: 'page' });
const links = [];
const pick = (prefix, n) => `${prefix}${Math.floor(rnd() ** 1.8 * n)}`; // skewed: a few people own a lot
for (let i = 0; i < N_ISSUES; i++) { links.push({ source: pick('p', N_PEOPLE), target: `i${i}` }); if (rnd() < 0.5) links.push({ source: `i${i}`, target: pick('i', N_ISSUES) }); }
for (let i = 0; i < N_PAGES; i++) { links.push({ source: pick('p', N_PEOPLE), target: `d${i}` }); links.push({ source: `d${i}`, target: pick('i', N_ISSUES) }); }
const clean = links.filter(l => l.source !== l.target);

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const hud = document.getElementById('hud');
let W = 0, H = 0, dpr = 1;
function resize() { dpr = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
addEventListener('resize', resize); resize();

const sim = forceSimulation(nodes)
  .force('link', forceLink(clean).id(d => d.id).distance(28).strength(0.6))
  .force('charge', forceManyBody().strength(-38))
  .force('center', forceCenter(W / 2, H / 2))
  .force('collide', forceCollide(5))
  .alphaDecay(0.005) // keep the simulation "hot" for ~20 s so we measure the expensive phase too
  .stop(); // we tick manually inside rAF

const color = { person: '#e8eef5', issue: '#3d7eff', page: '#2bb3a3' };
let t0 = performance.now(), frames = 0, phase = 'simulating';
const samples = { simulating: [], settled: [] };
let last = performance.now();

function frame(now) {
  const dt = now - last; last = now;
  if (sim.alpha() > sim.alphaMin()) sim.tick(); else phase = 'settled';
  // pulse a few "fragile" nodes so every frame repaints
  const pulse = 0.5 + 0.5 * Math.sin(now / 300);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(120,140,170,0.25)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const l of clean) { ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); }
  ctx.stroke();
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k]; const fragile = n.kind === 'person' && k < 4;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.kind === 'person' ? 4.5 : 3, 0, 6.2832);
    ctx.fillStyle = fragile ? `rgba(255,${60 + 60 * pulse},70,1)` : color[n.kind]; ctx.fill();
    if (fragile) { ctx.beginPath(); ctx.arc(n.x, n.y, 8 + 6 * pulse, 0, 6.2832); ctx.strokeStyle = 'rgba(255,80,80,0.35)'; ctx.stroke(); }
  }
  if (dt > 0 && now - t0 > 500) samples[phase].push(dt); // skip first 500 ms warm-up
  frames++;
  if (frames % 30 === 0) hud.textContent = report();
  requestAnimationFrame(frame);
}
function stats(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const mean = a.reduce((x, y) => x + y, 0) / a.length; return { frames: a.length, avgFps: +(1000 / mean).toFixed(1), p95FrameMs: +s[Math.floor(s.length * 0.95)].toFixed(2), worstFrameMs: +s[s.length - 1].toFixed(2) }; }
function report() { const r = { nodes: nodes.length, links: clean.length, phase, simulating: stats(samples.simulating), settled: stats(samples.settled), ua: navigator.userAgent }; window.__s6 = r; return JSON.stringify(r, null, 1); }
requestAnimationFrame(frame);
