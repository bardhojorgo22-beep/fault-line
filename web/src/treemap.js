// The map: every file is a tile, grouped by folder. Drawn on a canvas (thousands of tiles), squarified so tiles stay
// close to square. A second state can be played over the first: tiles change in the order the failure spreads.

/** Squarified treemap (Bruls, Huizing, van Wijk). items: [{ weight, ... }] -> [{ item, x, y, w, h }] */
export function squarify(items, x, y, w, h) {
  const out = [];
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  const list = [...items].sort((a, b) => b.weight - a.weight).map(item => ({ item, area: item.weight * scale }));
  const worst = (sum, max, min, side) => Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  let i = 0;
  while (i < list.length) {
    const side = Math.min(w, h);
    let sum = list[i].area; let j = i + 1;
    let ratio = worst(sum, list[i].area, list[i].area, side);
    while (j < list.length) {
      const next = sum + list[j].area;
      const r = worst(next, list[i].area, list[j].area, side);
      if (r > ratio) break;
      sum = next; ratio = r; j++;
    }
    const thick = sum / side;
    let offset = 0;
    for (let k = i; k < j; k++) {
      const len = list[k].area / thick;
      out.push(w >= h ? { item: list[k].item, x, y: y + offset, w: thick, h: len } : { item: list[k].item, x: x + offset, y, w: len, h: thick });
      offset += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    i = j;
  }
  return out;
}

const HEAD = 15; // folder label strip
const MAX_LINKS = 70; // travelling links drawn at once; more would hide the map
const LINK_MS = 380;
const clamp = x => Math.max(0, Math.min(1, x));
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = hex(a); const y = hex(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; };
const ease = t => 1 - (1 - t) ** 3;
/** How dark a fill is, to choose dark or white lettering on it. Takes "#rrggbb" or "rgb(r,g,b)". */
const isDark = c => {
  const [r, g, b] = c.startsWith('#') ? hex(c) : c.match(/\d+/g).map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b < 115;
};

export class MapView {
  /**
   * colors: { sole, gone, shared, none, done, stalled, slowed, handed, sheet, ink, ink2 }
   * onHover(tile|null, clientX, clientY), onPick(tile)
   */
  constructor(canvas, { colors, onHover, onPick }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.colors = colors;
    this.tiles = [];
    this.folders = [];
    this.groups = [];
    this.base = () => colors.none;
    this.over = null; // Map id -> { state, delay }
    this.frame = 0;
    this.t = Infinity;
    this.marked = null;
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(canvas.parentElement);
    canvas.addEventListener('pointermove', e => { const t = this.hit(e); this.mark(t?.id ?? null); onHover?.(t, e.clientX, e.clientY); });
    canvas.addEventListener('pointerleave', () => { this.mark(null); onHover?.(null); });
    canvas.addEventListener('click', e => { const t = this.hit(e); if (t) onPick?.(t); });
  }

  destroy() { this.resize.disconnect(); cancelAnimationFrame(this.frame); }

  setGroups(groups, colorOf) {
    this.groups = groups;
    this.base = colorOf;
    this.layout();
  }

  layout() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.floor(box.width); const h = Math.floor(box.height);
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w; this.h = h;
    this.tiles = []; this.folders = [];
    const sized = this.groups.map(g => ({ ...g, weight: g.items.reduce((s, i) => s + i.weight, 0) }));
    for (const f of squarify(sized, 0, 0, w, h)) {
      const label = f.h > 34 && f.w > 46;
      const inner = { x: f.x + 1.5, y: f.y + 1.5 + (label ? HEAD : 0), w: f.w - 3, h: f.h - 3 - (label ? HEAD : 0) };
      this.folders.push({ ...f, name: f.item.name, label });
      for (const t of squarify(f.item.items, inner.x, inner.y, inner.w, inner.h)) this.tiles.push({ ...t.item, x: t.x, y: t.y, w: t.w, h: t.h });
    }
    this.byId = new Map(this.tiles.map(t => [t.id, t]));
    this.draw();
  }

  hit(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left; const y = e.clientY - r.top;
    return this.tiles.find(t => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) || null;
  }

  mark(id) { if (id !== this.marked) { this.marked = id; if (!this.frame) this.draw(); } }

  /**
   * Show a failure over the base colours. steps: Map id -> { state: 'stalled'|'delayed'|'weakened'|'handed', hop, rank }.
   * Files change in hop order: the person's own files first, then what imports them.
   */
  play(steps, { animate = true, hopMs = 650, spreadMs = 520 } = {}) {
    cancelAnimationFrame(this.frame); this.frame = 0;
    const byHop = new Map();
    for (const [id, s] of steps) { if (!byHop.has(s.hop)) byHop.set(s.hop, []); byHop.get(s.hop).push({ id, ...s }); }
    this.over = new Map();
    let end = 0;
    for (const [hop, list] of byHop) {
      list.sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
      list.forEach((s, n) => {
        const delay = 150 + hop * hopMs + (list.length > 1 ? (n / (list.length - 1)) * spreadMs : 0);
        this.over.set(s.id, { state: s.state, delay, from: s.from, rank: s.rank });
        end = Math.max(end, delay + 800);
      });
    }
    // The links that carry the failure from one file to the next, heaviest first.
    this.links = [...this.over].filter(([, o]) => o.from && o.state !== 'weakened').sort((a, b) => b[1].rank - a[1].rank).slice(0, MAX_LINKS);
    if (!animate) { this.t = Infinity; this.draw(); return Promise.resolve(); }
    this.t = 0;
    const start = performance.now();
    return new Promise(resolve => {
      const step = now => {
        this.t = now - start;
        this.draw();
        if (this.t < end) this.frame = requestAnimationFrame(step);
        else { this.frame = 0; this.t = Infinity; this.draw(); resolve(); }
      };
      this.frame = requestAnimationFrame(step);
    });
  }

  clear() { cancelAnimationFrame(this.frame); this.frame = 0; this.over = null; this.links = []; this.draw(); }

  /** A line from one tile's centre towards another's, drawn up to `part` of the way. */
  link(from, to, part, alpha) {
    const a = this.byId.get(from); const b = this.byId.get(to);
    if (!a || !b || alpha <= 0 || part <= 0) return;
    const { ctx } = this;
    const x0 = a.x + a.w / 2; const y0 = a.y + a.h / 2;
    const x1 = x0 + (b.x + b.w / 2 - x0) * part; const y1 = y0 + (b.y + b.h / 2 - y0) * part;
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    for (const [style, width] of [[this.colors.ink, 4], ['#ffffff', 1.6]]) {
      ctx.strokeStyle = style; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x1, y1, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw() {
    const { ctx, colors } = this;
    if (!this.w) return;
    ctx.textAlign = 'left';
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.textBaseline = 'middle';
    for (const f of this.folders) {
      if (!f.label) continue;
      ctx.fillStyle = colors.ink2;
      ctx.font = '600 10.5px "Public Sans Variable", system-ui, sans-serif';
      this.text(f.name, f.x + 3, f.y + 9, f.w - 6);
    }
    for (const t of this.tiles) {
      const gap = t.w > 4 && t.h > 4 ? 1 : 0.25;
      const x = t.x + gap / 2; const y = t.y + gap / 2; const w = Math.max(0.5, t.w - gap); const h = Math.max(0.5, t.h - gap);
      let color = this.base(t.id);
      if (this.over) {
        // Everything not hit steps back, so the damage is what reads.
        const faded = mix(color, colors.sheet, 0.55);
        const o = this.over.get(t.id);
        const k = o ? Math.max(0, Math.min(1, (this.t - o.delay) / 320)) : 0;
        if (o && o.state !== 'weakened' && k > 0) {
          const handed = o.state === 'handed';
          const target = o.state === 'stalled' ? colors.stalled : handed ? colors.handed : colors.slowed;
          // Start from a mix with the sheet, so the change reads as a flash.
          color = mix(k < 0.35 || handed ? colors.sheet : colors.slowed, target, ease(k));
        } else {
          const fade = Math.min(1, this.t / 250);
          color = fade >= 1 ? faded : mix(color, faded, fade);
        }
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      if (w > 34 && h > 15) {
        ctx.fillStyle = isDark(color) ? '#ffffff' : colors.ink;
        ctx.font = '500 10px "JetBrains Mono Variable", ui-monospace, monospace';
        // A name cut to one or two letters says nothing: at least three, or none.
        this.text(t.label, x + 3, y + 9, w - 6, 3);
      }
      if (this.marked === t.id) {
        ctx.strokeStyle = colors.ink; ctx.lineWidth = 2;
        ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
      }
    }
    if (!this.over) return;
    if (Number.isFinite(this.t)) {
      for (const [id, o] of this.links) this.link(o.from, id, clamp((this.t - (o.delay - LINK_MS)) / LINK_MS), clamp(1 - (this.t - o.delay - 200) / 450));
    }
    // Pointing at a hit file keeps its path to the source on screen.
    let at = this.marked;
    for (let step = 0; step < 6 && this.over.get(at)?.from; step++) {
      this.link(this.over.get(at).from, at, 1, 1);
      at = this.over.get(at).from;
    }
  }

  text(s, x, y, max, least = 2) {
    const { ctx } = this;
    if (ctx.measureText(s).width <= max) { ctx.fillText(s, x, y); return; }
    let lo = 0; let hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ctx.measureText(`${s.slice(0, mid)}…`).width <= max) lo = mid; else hi = mid - 1; }
    if (lo >= least) ctx.fillText(`${s.slice(0, lo)}…`, x, y);
  }
}
