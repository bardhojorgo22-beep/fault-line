// Part B stage 2 (map glow-up): fit-to-panel, label placement without overlaps, shapes kept, reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDemoCompany, indexGraph, resolveConfig, computeCriticality, personExposure, simulate } from '../engine/index.js';
import { buildLayout, fitCamera, placeLabels, drawMap, anchorsFor, missed, revealDelay } from '../../static/app/src/mapview.js';
import { readTokens } from '../../static/app/src/tokens.js';

const T = readTokens(n => (n === 'font' ? 'sans-serif' : `#${(n.length * 7919).toString(16).padStart(6, '0').slice(0, 6)}`));
const graph = generateDemoCompany();
const cfg = resolveConfig();
const idx = indexGraph(graph, cfg);
const exposure = new Map(personExposure(idx, computeCriticality(idx)).map(p => [p.personId, p]));
const layoutFor = aspect => { const L = buildLayout(graph, { exposure, idx, T, aspect }); for (let i = 0; i < 300; i++) L.sim.tick(); return L; };
const bbox = ns => ns.reduce((b, n) => [Math.min(b[0], n.x - n.r), Math.min(b[1], n.y - n.r), Math.max(b[2], n.x + n.r), Math.max(b[3], n.y + n.r)], [Infinity, Infinity, -Infinity, -Infinity]);

test('team anchors follow the panel shape: a wide panel gets a wide layout', () => {
  const wide = bbox(layoutFor(3).nodes), round = bbox(layoutFor(1).nodes);
  const ar = b => (b[2] - b[0]) / (b[3] - b[1]);
  assert.ok(ar(wide) > ar(round) * 1.3, `wide ${ar(wide).toFixed(2)} vs round ${ar(round).toFixed(2)}`);
  assert.deepEqual(anchorsFor(4, 9)(0), { x: 170 * 3.4, y: 0 }, 'aspect is capped');
});

// Map panel sizes measured on our dev site for the three app widths (canvas = app width - 360 px side panel).
const PANELS = [{ app: 1536, W: 1176, H: 320, top: 30 }, { app: 1216, W: 856, H: 270, top: 30 }, { app: 777, W: 417, H: 270, top: 52 }];
for (const P of PANELS) {
  test(`fit-to-panel at ${P.app} px: the map uses the panel width or height, and stays clear of the legend`, () => {
    const L = layoutFor(P.W / (P.H - P.top));
    const cam = fitCamera(L.nodes, P.W, P.H, { top: P.top, bottom: 0 });
    // Screen box: positions use kx/ky, node radii use k (as drawMap draws them).
    const b = L.nodes.reduce((q, n) => { const sx = cam.x + n.x * cam.kx, sy = cam.y + n.y * cam.ky, r = n.r * cam.k; return [Math.min(q[0], sx - r), Math.min(q[1], sy - r), Math.max(q[2], sx + r), Math.max(q[3], sy + r)]; }, [Infinity, Infinity, -Infinity, -Infinity]);
    assert.ok(cam.kx <= cam.ky * 2.6 + 1e-9 && cam.ky <= cam.kx * 1.25 + 1e-9, 'stretch capped');
    const usedW = (b[2] - b[0]) / (P.W - 48), usedH = (b[3] - b[1]) / (P.H - P.top - 16 - 6 - 10);
    // Measured on the demo company: width 77% / 87% / 92% (1536 / 1216 / 777), height 91%; it was 33-56% of the width.
    assert.ok(Math.max(usedW, usedH) > 0.88, `fills one direction: w ${usedW.toFixed(2)} h ${usedH.toFixed(2)}`);
    assert.ok(usedW > 0.75, `uses ${Math.round(usedW * 100)}% of the width`);
    assert.ok(b[1] >= P.top + 16, 'nothing under the headline/legend, room for a label above the top node');
    assert.ok(b[0] >= 23 && b[2] <= P.W - 23 && b[3] <= P.H - 9, 'margins kept');
  });
}

test('labels never overlap each other, other people or the legend, and stay inside the panel', () => {
  const avoid = [[0, 0, 400, 40]]; // legend box
  const cands = [
    { id: 'a', sx: 100, sy: 60, sr: 8, w: 80, h: 12 }, // above would hit the legend -> goes below
    { id: 'b', sx: 110, sy: 64, sr: 6, w: 80, h: 12 }, // crowded neighbour
    { id: 'c', sx: 300, sy: 200, sr: 6, w: 60, h: 12 },
    { id: 'd', sx: 595, sy: 200, sr: 6, w: 60, h: 12 }, // at the right edge
  ];
  const nodeBoxes = cands.map(c => ({ id: c.id, box: [c.sx - c.sr, c.sy - c.sr, c.sx + c.sr, c.sy + c.sr] }));
  const out = placeLabels(cands, { W: 600, H: 300, avoid, nodeBoxes });
  const ov = (p, q) => p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1];
  for (const s of out) {
    assert.ok(!avoid.some(a => ov(s.box, a)), `${s.id} under the legend`);
    assert.ok(s.box[0] >= 0 && s.box[2] <= 600 && s.box[1] >= 0 && s.box[3] <= 300, `${s.id} outside`);
    assert.ok(!nodeBoxes.some(n => n.id !== s.id && ov(s.box, n.box)), `${s.id} covers another person`);
    for (const t of out) if (t !== s) assert.ok(!ov(s.box, t.box), `${s.id} overlaps ${t.id}`);
  }
  const a = out.find(s => s.id === 'a');
  assert.ok(a && a.y > 60, 'the label that would hit the legend moved below its node');
  assert.ok(out.find(s => s.id === 'd'), 'edge label found a spot (left of its node)');
});

// A canvas stand-in that records what is filled and stroked, and in which colour.
function fakeCtx() {
  const ops = [];
  const c = { ops, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', shadowColor: '', shadowBlur: 0, shadowOffsetY: 0,
    setTransform() {}, clearRect() {}, beginPath() { c.path = []; }, moveTo(x, y) { c.path.push(['m', x, y]); }, lineTo(x, y) { c.path.push(['l', x, y]); },
    arc(x, y, r) { c.path.push(['a', x, y, r]); }, closePath() {}, fill() { ops.push(['fill', c.fillStyle, c.path]); }, stroke() { ops.push(['stroke', c.strokeStyle, c.path]); },
    createRadialGradient() { return { addColorStop() {} }; }, measureText: t => ({ width: t.length * 6 }), strokeText() {}, fillText(t) { ops.push(['text', t]); } };
  return c;
}

test('scenario drawing keeps the shapes: ring = stalled, hollow = weakened, outer ring = misses due date, x = unavailable', () => {
  const L = layoutFor(2);
  const result = simulate(graph, { remove: { type: 'person', id: [...exposure.values()].sort((a, b) => b.soleCriticality - a.soleCriticality)[0].personId }, config: cfg });
  const rows = new Map(result.affected.map(r => [r.id, r]));
  const day = 999;
  const st = { nodes: L.nodes, links: L.links, byId: L.byId, result, rows, day, revealAt: 0, selected: null, hover: null, top3: new Set(), cam: { k: 1, x: 0, y: 0 } };
  const ctx = fakeCtx();
  drawMap(ctx, st, { W: 800, H: 400, DPR: 1, rm: true, avoid: [], font: 'sans-serif' }, 0, T); // reduced motion: end state at once
  const fills = ctx.ops.filter(o => o[0] === 'fill');
  const stalled = result.affected.filter(r => r.state === 'stalled'), weakened = result.affected.filter(r => r.state === 'weakened');
  assert.ok(stalled.length && weakened.length);
  const centreHoles = fills.filter(o => o[1] === T.bg && o[2][0][0] === 'a');
  assert.equal(centreHoles.length, stalled.length + weakened.length, 'every stalled and weakened node has its dark centre (ring / hollow)');
  const outer = ctx.ops.filter(o => o[0] === 'stroke' && o[1].startsWith('rgba') && o[2].length === 1 && o[2][0][0] === 'a');
  assert.ok(outer.length >= result.affected.filter(r => missed(r, day)).length, 'outer rings for missed due dates');
  const xs = ctx.ops.filter(o => o[0] === 'stroke' && o[1] === T.stall && o[2].filter(p => p[0] === 'm').length === 2);
  assert.equal(xs.length, result.meta.scenario.removedPeople.length, 'one x per unavailable person');
  assert.ok(ctx.ops.some(o => o[0] === 'text'), 'labels drawn');
});

test('reduced motion: every affected node is drawn at once (no waiting for the cascade)', () => {
  const L = layoutFor(2);
  const pid = graph.people[0].id;
  const result = simulate(graph, { remove: { type: 'person', id: pid }, config: cfg });
  const st = { nodes: L.nodes, links: L.links, byId: L.byId, result, rows: new Map(result.affected.map(r => [r.id, r])), day: 0, revealAt: 1000, selected: null, hover: null, top3: new Set(), cam: { k: 1, x: 0, y: 0 } };
  const deep = result.affected.filter(r => revealDelay(r) > 0);
  const count = rm => { const c = fakeCtx(); drawMap(c, st, { W: 800, H: 400, DPR: 1, rm, avoid: [], font: 'x' }, 1000, T); return c.ops.filter(o => o[0] === 'fill' && (o[1] === T.stall || o[1] === T.delay || o[1] === T.weak || o[1] === T.missed)).length; };
  if (deep.length) assert.ok(count(true) > count(false), 'with motion, deeper hops wait; reduced motion shows them now');
  assert.ok(count(true) >= result.affected.filter(r => r.state !== 'weakened').length);
});

test('the perf harness (perf.html) is local only: the app build has index.html as its only entry', async () => {
  const { readFileSync } = await import('node:fs');
  const cfgSrc = readFileSync(new URL('../../static/app/vite.config.js', import.meta.url), 'utf8');
  assert.ok(!/perf|rollupOptions|input/.test(cfgSrc), 'vite builds only index.html');
  const manifest = readFileSync(new URL('../../manifest.yml', import.meta.url), 'utf8');
  assert.ok(!/perf\.html/.test(manifest));
});
