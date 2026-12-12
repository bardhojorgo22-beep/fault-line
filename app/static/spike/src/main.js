// Stage-1 spike UI: S6 graph and frame-rate probe inside the Atlassian iframe, plus S9 and S4 capability probes.
import './style.css';
import { invoke, rovo, view } from '@forge/bridge';
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } from 'd3-force';

const out = document.getElementById('out');
const results = { s6: null, s9: {}, s4read: null };
const render = () => { out.textContent = JSON.stringify(results, null, 1); };

// ---- S9: capability probes (each one isolated so one failure doesn't hide the others) ----
async function probe() {
  try { results.s9.rovoEnabled = await rovo.isEnabled(); } catch (e) { results.s9.rovoEnabled = `error: ${String(e).slice(0, 200)}`; }
  try { const ctx = await view.getContext(); results.s9.context = { moduleKey: ctx.moduleKey, product: ctx.extension?.type, environmentType: ctx.environmentType, license: ctx.license ?? null, theme: ctx.theme?.colorMode ?? null }; } catch (e) { results.s9.context = `error: ${String(e).slice(0, 200)}`; }
  try { results.twgIntrospect = await invoke('twgIntrospect'); } catch (e) { results.twgIntrospect = 'error: ' + String(e).slice(0, 300); }
  render();
  try { results.capabilities = await invoke('capabilities'); } catch (e) { results.capabilities = 'error: ' + String(e).slice(0, 300); }
  render();
}
document.getElementById('openAgent').onclick = async () => {
  try { await rovo.open({ type: 'forge', agentName: 'Fault Line', agentKey: 'fault-line-agent', prompt: 'What happens if Priya Raman (demo) is suddenly unavailable?' }); results.s9.rovoOpen = 'ok'; }
  catch (e) { results.s9.rovoOpen = `error: ${String(e).slice(0, 200)}`; }
  render();
};

// ---- S6: the same 300-node graph as spikes/s6-graph, now inside the Forge iframe ----
const N_PEOPLE = 60, N_ISSUES = 160, N_PAGES = 80;
let seed = 42; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const nodes = [];
for (let i = 0; i < N_PEOPLE; i++) nodes.push({ id: `p${i}`, kind: 'person' });
for (let i = 0; i < N_ISSUES; i++) nodes.push({ id: `i${i}`, kind: 'issue' });
for (let i = 0; i < N_PAGES; i++) nodes.push({ id: `d${i}`, kind: 'page' });
const links = [];
const pick = (prefix, n) => `${prefix}${Math.floor(rnd() ** 1.8 * n)}`;
for (let i = 0; i < N_ISSUES; i++) { links.push({ source: pick('p', N_PEOPLE), target: `i${i}` }); if (rnd() < 0.5) links.push({ source: `i${i}`, target: pick('i', N_ISSUES) }); }
for (let i = 0; i < N_PAGES; i++) { links.push({ source: pick('p', N_PEOPLE), target: `d${i}` }); links.push({ source: `d${i}`, target: pick('i', N_ISSUES) }); }
const clean = links.filter(l => l.source !== l.target);

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 0, H = 0;
function resize() { const dpr = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
addEventListener('resize', resize); resize();
const sim = forceSimulation(nodes)
  .force('link', forceLink(clean).id(d => d.id).distance(28).strength(0.6))
  .force('charge', forceManyBody().strength(-38))
  .force('center', forceCenter(W / 2 + 200, H / 2))
  .force('collide', forceCollide(5))
  .alphaDecay(0.005).stop();
const color = { person: '#e8eef5', issue: '#3d7eff', page: '#2bb3a3' };
const t0 = performance.now(); let last = t0, phase = 'simulating', frames = 0;
const samples = { simulating: [], settled: [] };
function stats(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const mean = a.reduce((x, y) => x + y, 0) / a.length; return { frames: a.length, avgFps: +(1000 / mean).toFixed(1), p95FrameMs: +s[Math.floor(s.length * 0.95)].toFixed(2), worstFrameMs: +s[s.length - 1].toFixed(2) }; }
function frame(now) {
  const dt = now - last; last = now;
  if (sim.alpha() > sim.alphaMin()) sim.tick(); else phase = 'settled';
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
  if (dt > 0 && now - t0 > 500) samples[phase].push(dt);
  if (++frames % 60 === 0) { results.s6 = { nodes: nodes.length, links: clean.length, phase, viewport: [innerWidth, innerHeight, devicePixelRatio], simulating: stats(samples.simulating), settled: stats(samples.settled) }; render(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
probe();
