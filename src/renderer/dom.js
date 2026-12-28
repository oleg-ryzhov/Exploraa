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
