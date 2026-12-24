// A tiny DOM builder. File paths and names come from strangers' repositories, so text only ever goes in as text
// nodes: nothing in this site builds HTML from strings.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function replace(el, ...children) {
  el.textContent = '';
  return append(el, children);
}

export const num = n => Math.round(n).toLocaleString('en-US');
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const pct = x => `${Math.round(x * 100)}%`;
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tells a screen reader that something has arrived. The line is in the page from the start: a live region that appears
    already filled is often not read. */
export const say = text => { document.getElementById('say').textContent = text; };

/** Puts the keyboard on something, such as the heading of a new panel, and leaves the page where it is. What the keyboard
    cannot reach by itself is made able to hold it; a control keeps its own place in the order. */
export function focusOn(el) {
  if (!el.hasAttribute('tabindex') && !el.matches('a[href], button, input, summary')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/** The skip link moves the keyboard without touching the address, which the main page reads as a route. */
export function skipLink() {
  const link = document.querySelector('.skip');
  link.addEventListener('click', event => {
    event.preventDefault();
    const target = document.getElementById(link.hash.slice(1));
    focusOn(target);
    target.scrollIntoView();
  });
}
