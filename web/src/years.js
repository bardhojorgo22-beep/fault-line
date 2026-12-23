// "How it got this way": two small charts, one series each, from the scan's year-end measurements.
import { h, num } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};
const H = 168;
const PAD = { left: 38, right: 34, top: 12, bottom: 22 };

/** One chart. step: hold each value until the next year (counts), otherwise join the points. */
function chart(years, { value, max, ticks, format, color, step, label, onTip }) {
  const box = h('div', { class: 'chart' });
  const draw = () => {
    const w = Math.floor(box.clientWidth);
    if (!w) return;
    const x = i => PAD.left + (years.length === 1 ? 0 : (i / (years.length - 1)) * (w - PAD.left - PAD.right));
    const y = v => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
    const root = svg('svg', { width: w, height: H, role: 'img', 'aria-label': `${label}, ${years[0].year} to ${years.at(-1).year}: from ${format(value(years[0]))} to ${format(value(years.at(-1)))}` });
    for (const t of ticks) {
      root.append(svg('line', { x1: PAD.left, x2: w - PAD.right, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'grid' }));
      root.append(svg('text', { x: PAD.left - 7, y: y(t) + 4, 'text-anchor': 'end' }, format(t)));
    }
    const marks = [0, Math.floor((years.length - 1) / 2), years.length - 1];
    for (const i of new Set(marks)) root.append(svg('text', { x: x(i), y: H - 5, 'text-anchor': i === 0 ? 'start' : i === years.length - 1 ? 'end' : 'middle' }, years[i].year));
    const d = years.map((p, i) => (i === 0 ? `M${x(i)} ${y(value(p))}` : step ? `H${x(i)} V${y(value(p))}` : `L${x(i)} ${y(value(p))}`)).join(' ');
    root.append(svg('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    const end = years.length - 1;
    root.append(svg('circle', { cx: x(end), cy: y(value(years[end])), r: 4, fill: color, stroke: '#ffffff', 'stroke-width': 2 }));
    root.append(svg('text', { x: x(end) + 7, y: y(value(years[end])) + 4, class: 'endpoint' }, format(value(years[end]))));
    const cross = svg('line', { y1: PAD.top, y2: H - PAD.bottom, class: 'cross', visibility: 'hidden' });
    root.append(cross);
    root.addEventListener('pointermove', e => {
      const px = e.clientX - root.getBoundingClientRect().left;
      const i = Math.max(0, Math.min(end, Math.round(((px - PAD.left) / (w - PAD.left - PAD.right)) * end)));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      const p = years[i];
      onTip([h('strong', null, `End of ${p.year}${i === end ? ' (so far)' : ''}`), h('span', null, `${label}: ${format(value(p))}. ${num(p.files)} files, ${num(p.people)} authors.`)], e.clientX, e.clientY);
    });
    root.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); onTip(null); });
    box.replaceChildren(root);
  };
  return { box, draw };
}

/** Returns { el, destroy } or null when there is too little history to show a trend. */
export function yearsSection(years, onTip) {
  if (!years || years.length < 3) return null;
  // Ticks are whole numbers, evenly spaced: every number up to 4, above that the top is made even to halve it.
  const most = Math.max(3, ...years.map(p => p.truckFactor));
  const top = most <= 4 ? most : most + (most % 2);
  const factorTicks = most <= 4 ? Array.from({ length: top + 1 }, (_, i) => i) : [0, top / 2, top];
  const share = chart(years, { value: p => p.soleShare * 100, max: 100, ticks: [0, 50, 100], format: v => `${Math.round(v)}%`, color: '#c8860a', step: false, label: 'Files with one author', onTip });
  const factor = chart(years, { value: p => p.truckFactor, max: top, ticks: factorTicks, format: v => String(v), color: '#15212b', step: true, label: 'Truck factor', onTip });
  const el = h('section', { class: 'years' },
    h('h3', null, 'How it got this way'),
    h('p', { class: 'muted' }, 'Measured at the end of each year with the same rules as today.'),
    h('div', { class: 'years-grid' },
      h('figure', null, h('figcaption', null, 'Files with one author'), share.box),
      h('figure', null, h('figcaption', null, 'Truck factor'), factor.box)),
    h('details', null, h('summary', null, 'The numbers by year'),
      h('table', null,
        h('thead', null, h('tr', null, ['Year', 'Files', 'One author', 'Truck factor', 'Authors'].map(t => h('th', null, t)))),
        h('tbody', null, years.map(p => h('tr', null, [p.year, num(p.files), `${Math.round(p.soleShare * 100)}%`, p.truckFactor, num(p.people)].map(v => h('td', null, String(v)))))))));
  // Redrawn on the next frame, for the same reason as the map.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { share.draw(); factor.draw(); });
  });
  observer.observe(el);
  return { el, destroy: () => { observer.disconnect(); cancelAnimationFrame(frame); } };
}
