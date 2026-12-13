// Before/after split: two small maps side by side, "today" and "the day after {person} is gone", opened from the
// scenario panel. Same layout, same scenario result as the main map; the connections of the unavailable person(s)
// drop out on the right. Every number comes from the scenario result and the map's own links.
import { fitCamera, drawMap, missed } from './mapview.js';
import { tokens, alpha } from './tokens.js';

export const SPLIT = { holdMs: 600, dropMs: 1400, dropPx: 28 };
const idOf = end => (typeof end === 'object' ? end.id : end);

// Pure: which map connections the scenario removes, and the counts shown under the two maps.
export function splitSummary(result, links) {
  const removed = new Set(result.meta.scenario.removedPeople.map(p => p.id));
  const lost = links.filter(l => removed.has(idOf(l.source)) || removed.has(idOf(l.target)));
  const lostSet = new Set(lost);
  const s = result.summary;
  return {
    label: result.meta.scenario.label,
    removed, lost, kept: links.filter(l => !lostSet.has(l)),
    today: { connections: links.length },
    after: {
      connections: links.length - lost.length, lost: lost.length,
      stalled: s.stalled, delayed: s.delayed,
      missedByDay1: result.affected.filter(r => missed(r, 1)).length,
    },
  };
}

export const afterTitle = label => `The day after ${label} is gone`;

// The dropping-out animation: 1 = fully visible in place, 0 = gone. Reduced motion: gone at once.
export function dropState(t, rm) {
  if (rm) return { a: 0, dy: 0 };
  if (t <= SPLIT.holdMs) return { a: 1, dy: 0 };
  const u = Math.min(1, (t - SPLIT.holdMs) / SPLIT.dropMs);
  return { a: 1 - u, dy: SPLIT.dropPx * u * u };
}

// DOM part: draws into two canvases inside the modal card until the modal closes.
export function openSplit(card, S, { rm }) {
  const sum = splitSummary(S.result, S.links);
  const cv = [card.querySelector('#splitL'), card.querySelector('#splitR')];
  let t0 = performance.now();
  card.querySelector('#splitReplay').onclick = () => { t0 = performance.now(); };
  const frame = now => {
    if (!card.isConnected || card.closest('[hidden]') || !card.querySelector('#splitL')) return;
    drawSplit(cv, S, sum, now, now - t0, rm);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return sum;
}

// One frame of both maps (the page and the local perf harness use this). t = ms since the view opened (or Replay).
export function drawSplit(cv, S, sum, now, t, rm) {
  const top3 = S.top3 || new Set((S.ranked || []).slice(0, 3).map(r => r.p.id));
  const T = tokens();
  cv.forEach((c, i) => {
    const r = c.getBoundingClientRect(); const DPR = window.devicePixelRatio || 1;
    const W = Math.round(r.width), H = Math.round(r.height);
    if (!W || !H) return;
    if (c.width !== W * DPR || c.height !== H * DPR) { c.width = W * DPR; c.height = H * DPR; }
    const ctx = c.getContext('2d');
    const cam = fitCamera(S.nodes, W, H, { top: 0, bottom: 0 }, { margin: 14, maxStretch: 1.6 });
    const base = { ...S, cam, top3, hover: null, selected: null, fadeFrom: undefined, revealStepMs: undefined };
    const view = { W, H, DPR, rm, avoid: [], font: T.font };
    if (i === 0) drawMap(ctx, { ...base, result: null, rows: new Map() }, view, now, T);
    else {
      drawMap(ctx, { ...base, links: sum.kept, day: 1, revealAt: -1e9 }, view, now, T);
      const d = dropState(t, rm);
      if (d.a > 0) {
        const kx = cam.kx ?? cam.k, ky = cam.ky ?? cam.k;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.strokeStyle = alpha(T.stall, 0.85 * d.a); ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const l of sum.lost) { ctx.moveTo(cam.x + l.source.x * kx, cam.y + l.source.y * ky + d.dy); ctx.lineTo(cam.x + l.target.x * kx, cam.y + l.target.y * ky + d.dy); }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
  });
}
