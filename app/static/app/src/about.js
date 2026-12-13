// About + diagnostics. "Measure" records REAL frame times of this page while a cascade plays, and records whether the
// tab was visible and focused (background tabs are throttled, so such readings are marked invalid).
import { invoke } from '@forge/bridge';
import { S, modal, closeModal, esc, runScenario } from './main.js';
import { openHealRemove } from './heal.js';

export async function openAbout() {
  const card = modal(`<h2>About Fault Line</h2>
    <p>Fault Line maps who works on what, finds work only one person can do, and simulates what happens when a person, team or vendor is suddenly unavailable. Every result shows its reason chain.</p>
    <ul>
      <li>The model is a <b>heuristic</b>: it shows the consequences of its stated assumptions. It does not predict the future.</li>
      <li>The demo company is <b>synthetic</b>. Site data is a snapshot, and each person sees only the items they can open. Fault Line writes to Jira only when you confirm it (demo data, handover tasks).</li>
      <li>It does not blame anyone: concentration of knowledge is a property of the work, not a judgement of people.</li>
    </ul>
    <h3>Capabilities on this site</h3><div id="caps" class="small">checking…</div>
    <h3>Diagnostics</h3>
    <div class="row"><button id="measure">Measure frame rate (10 s, plays the top scenario)</button><button id="healTasks">Handover tasks…</button><button id="close">Close</button></div>
    <p class="small" id="loadTimes">${S.timing ? esc(`First load of this page: loading screen painted at ${S.timing.firstPaintMs ?? '?'} ms, backend bootstrap ${S.timing.bootMs} ms, data ${S.timing.dataMs} ms, map drawn at ${S.timing.readyMs} ms (from when the app frame opened).`) : ''}</p>
    <pre id="perf" class="mono"></pre>`);
  card.querySelector('#close').onclick = closeModal;
  card.querySelector('#measure').onclick = () => measure(card);
  card.querySelector('#healTasks').onclick = () => openHealRemove();
  invoke('capabilities').then(c => {
    // Rovo can only be checked in the browser: fill in what the page found with rovo.isEnabled().
    if (c?.rovo && S.rovoChecked) c.rovo = { status: S.rovo ? 'available' : 'not_enabled' };
    const el = card.querySelector('#caps');
    if (el) el.textContent = Object.entries(c || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? (v.available ?? v.status ?? JSON.stringify(v).slice(0, 60)) : v}`).join(' · ');
  }).catch(() => {});
}

function stats(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mean = a.reduce((x, y) => x + y, 0) / a.length;
  return { frames: a.length, avgFps: +(1000 / mean).toFixed(1), p95FrameMs: +s[Math.floor(s.length * 0.95)].toFixed(2), worstFrameMs: +s[s.length - 1].toFixed(2) };
}

function measure(card) {
  closeModal();
  const preset = S.presets[0];
  if (preset) runScenario(preset);
  const samples = [], longs = [], tasks = [];
  let po = null;
  try { po = new PerformanceObserver(l => { for (const e of l.getEntries()) tasks.push([Math.round(e.startTime - t0), Math.round(e.duration)]); }); po.observe({ type: longtask, buffered: false }); } catch { /* not supported */ }
  let maxDraw = 0;
  let last = 0, visibleAll = true, focusedAll = true;
  const t0 = performance.now();
  S.frameHook = now => {
    if (last) { samples.push(now - last); if (now - last > 50) longs.push([Math.round(last - t0), Math.round(now - last), Math.round(S.lastDrawMs || 0)]); }
    maxDraw = Math.max(maxDraw, S.lastDrawMs || 0);
    last = now;
    visibleAll &&= document.visibilityState === 'visible';
    focusedAll &&= document.hasFocus();
    if (now - t0 >= 10000) {
      S.frameHook = null; po?.disconnect();
      const out = {
        measuredAt: new Date().toISOString(), dataset: S.dataset, scenario: preset?.label || null,
        nodes: S.nodes.length, links: S.links.length, viewport: [innerWidth, innerHeight, devicePixelRatio],
        visibleWholeTime: visibleAll, focusedWholeTime: focusedAll, valid: visibleAll,
        layoutMs: S.layoutMs, analysisMs: S.analysisMs, simulateMs: S.simMs, frames: stats(samples), maxDrawMs: +maxDraw.toFixed(1), longFrames: longs, // [ms since start, frame ms, draw ms of that frame]
        longTasks: tasks, // browser long-task entries [ms since start, duration]
      };
      console.log('[FaultLine perf]', JSON.stringify(out));
      const c = modal(`<h2>Frame rate</h2><pre class="mono" id="perfOut">${esc(JSON.stringify(out, null, 1))}</pre><div class="row"><button id="close">Close</button></div>`);
      c.querySelector('#close').onclick = closeModal;
    }
  };
}
