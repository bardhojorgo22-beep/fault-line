// Design tokens live in ONE place: the :root block of style.css. The map is drawn on a canvas, which can't use CSS
// variables, so it reads them here once. No colour literal is allowed anywhere else in the UI code (tested).
export const TOKEN_NAMES = {
  bg: 'bg', text: 'text', white: 'white', stall: 'stall', delay: 'delay', weak: 'weak', doc: 'doc', missed: 'missed',
  person: 'map-person', work: 'map-work', page: 'map-page', done: 'map-done', removed: 'map-removed',
  removedLabel: 'map-removed-label', label: 'map-label', link: 'map-link', font: 'font',
  team1: 'team-1', team2: 'team-2', team3: 'team-3', team4: 'team-4', team5: 'team-5', team6: 'team-6', team7: 'team-7', team8: 'team-8',
};

// get(name) returns the raw value of --name (the page passes getComputedStyle; tests pass the parsed CSS).
export function readTokens(get) {
  const t = {};
  for (const [k, name] of Object.entries(TOKEN_NAMES)) t[k] = String(get(name) || '').trim();
  t.teams = [t.team1, t.team2, t.team3, t.team4, t.team5, t.team6, t.team7, t.team8];
  t.state = { stalled: t.stall, delayed: t.delay, weakened: t.weak, 'orphaned-doc': t.doc };
  return t;
}

let cache = null;
export function tokens() {
  if (cache) return cache;
  const cs = getComputedStyle(document.documentElement);
  cache = readTokens(n => cs.getPropertyValue(`--${n}`));
  return cache;
}

// "#rgb" or "#rrggbb" plus an opacity -> "rgba(r,g,b,a)" (canvas strokes and fills that fade).
export function alpha(hex, a) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  if (h.length !== 6 || Number.isNaN(n)) return hex;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
