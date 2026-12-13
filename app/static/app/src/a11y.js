// Keyboard access for clickable list rows (people, work items). Rows are <li> elements, so they need
// tabindex="0" role="button" in the markup and this handler, or keyboard users cannot reach them.

/** Enter and Space activate a role="button" element, as they do a native button. */
export const isActivateKey = e => e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';

/** Run fn on click, and on Enter or Space when the element has focus. */
export function onActivate(el, fn) {
  el.onclick = fn;
  el.onkeydown = e => { if (isActivateKey(e)) { e.preventDefault(); fn(); } };
}
