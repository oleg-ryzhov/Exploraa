import ICONS from './ui-icons.js';

/** Tiny element builder: h('div', {class: 'x', onclick: fn}, 'text', child) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export function icon(name, size = 20) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICONS[name] || ''); p.setAttribute('fill', 'currentColor');
  svg.append(p);
  return svg;
}

export const api = new Proxy({}, {
  get: (_t, method) => async (...args) => {
    const r = await window.exploraa.call(method, ...args);
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
    return r.value;
  },
});

export const debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); return d; };
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const fileURL = (host, p, query = '') => `exploraa://${host}${p.split('/').map(encodeURIComponent).join('/')}${query}`;
export const dirname = (p) => (p.lastIndexOf('/') > 0 ? p.slice(0, p.lastIndexOf('/')) : '/');
export const basename = (p) => p.slice(p.lastIndexOf('/') + 1) || p;
/** The key of a letter by its place on the keyboard when the layout isn't Latin, so Ctrl+C works with Cyrillic or Greek too. */
export const keyOf = (e) => (/^Key[A-Z]$/.test(e.code) && !/^[a-z]$/i.test(e.key) ? (e.shiftKey ? e.code[3] : e.code[3].toLowerCase()) : e.key);
export const isPath = (loc) => loc.startsWith('/');

/**
 * Turns the movement of a wheel or trackpad into single steps: the result is -1, 0 or 1.
 * After a swipe macOS keeps sending movement that fades away. It belongs to the same swipe, so after
 * a step nothing counts until there is a pause, a new push, or steady movement for `again` ms.
 */
export function stepper(need, again) {
  let sum = 0, at = -Infinity, stepped = 0, way = 0, peak = 0, low = Infinity;      // way: where the last step went, 0 once it is over
  return (delta, now) => {
    if (now - at > 150) way = sum = 0;
    at = now;
    if (!delta) return 0;
    const size = Math.abs(delta);
    if (way) {
      peak = Math.max(peak, size);
      if (size < peak / 2) low = Math.min(low, size);
      const back = Math.sign(delta) !== way && size > 3, push = size > low * 2 + 8, steady = now - stepped > again && size > peak * 0.7;
      if (!back && !push && !steady) return 0;
      way = sum = 0;
    }
    sum += delta;
    if (Math.abs(sum) < need) return 0;
    way = Math.sign(sum); sum = 0; stepped = now; peak = size; low = Infinity;
    return way;
  };
}

/** Lets a divider be dragged. `apply` gets the distance moved; double-click resets. */
export function splitter(el, { start, move, end, reset }) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, from = start();
    document.body.classList.add('resizing');
    el.classList.add('active');
    const onMove = (ev) => move(from, ev.clientX - x0);
    const stop = () => {
      el.removeEventListener('pointermove', onMove);
      document.body.classList.remove('resizing'); el.classList.remove('active');
      end?.();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('lostpointercapture', stop, { once: true });
  });
  if (reset) el.addEventListener('dblclick', reset);
}
