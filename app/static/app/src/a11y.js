// Keyboard access for clickable list rows (people, work items). Rows are <li> elements, so they need
// tabindex="0" role="button" in the markup and this handler, or keyboard users cannot reach them.

/** Enter and Space activate a role="button" element, as they do a native button. */
export const isActivateKey = e => e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';

/** Run fn on click, and on Enter or Space when the element has focus. */
export function onActivate(el, fn) {
  el.onclick = fn;
  el.onkeydown = e => { if (isActivateKey(e)) { e.preventDefault(); fn(); } };
}

/**
 * The "?" detail popover: opens on click and on keyboard focus, closes on Escape (and when focus leaves).
 * A focus that comes from the mouse doesn't open it: the click that follows toggles it (otherwise the
 * click would close what the focus just opened). Pure, so it is testable without a DOM.
 */
export function popoverNext(open, e) {
  if (e.type === 'focus') return e.pointer ? open : true;
  if (e.type === 'blur') return false;
  if (e.type === 'click') return !open;
  if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Esc')) return false;
  return open;
}

/** Wire a button to a popover element with popoverNext. */
export function wirePopover(btn, pop) {
  let open = false, pointer = false;
  const set = v => { open = v; pop.hidden = !v; btn.setAttribute('aria-expanded', String(v)); };
  btn.onpointerdown = () => { pointer = true; };
  btn.onfocus = () => { set(popoverNext(open, { type: 'focus', pointer })); pointer = false; };
  btn.onblur = () => set(popoverNext(open, { type: 'blur' }));
  btn.onclick = () => set(popoverNext(open, { type: 'click' }));
  btn.onkeydown = e => { if (e.key === 'Escape' || e.key === 'Esc') { e.stopPropagation(); set(popoverNext(open, e)); } };
  set(false);
}
