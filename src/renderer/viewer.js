// The viewer for pictures, videos and music. Opening one file brings the whole folder along.
import { api, clamp, fileURL, h, icon, keyOf, stepper } from './dom.js';
import { typeIcon } from './file-icons.js';
import { player } from './player.js';
import { WEB_IMAGES, kindOf } from '../shared/types.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), strip = $('strip'), root = document.documentElement;
const data = await api.viewerData();
const { files } = data;
let at = clamp(data.index || 0, 0, files.length - 1), pic = null;
let zoom = 1, x = 0, y = 0, turn = 0, fitted = true, playing = false, showStrip = true, media = null, full = false;
const removed = [];        // what was deleted here, in case it comes back

root.classList.toggle('mac-buttons', data.isMac && data.macButtons);
const isPicture = (f) => kindOf(f) === 'image';
const source = (f) => fileURL(WEB_IMAGES.has(f.ext) ? 'file' : 'image', f.path, `?v=${f.mtime}`);
const cover = (f) => { const img = h('img', { src: fileURL('thumb', f.path, `?s=512&v=${f.mtime}`), alt: '', draggable: false, onerror: () => { img.onerror = null; img.src = typeIcon('audio', f.ext); } }); return img; };

/* ---------- buttons ---------- */

const button = (name, label, key, run) => h('button', { title: key ? `${label} (${key})` : label, 'aria-label': label, onclick: run }, icon(name));
const level = h('button', { id: 'level', title: 'Fit or actual size (Z)', onclick: () => (fitted ? zoomTo(1) : fit()) }, 'Fit');
const tools = {
  out: button('zoom_out', 'Zoom out', '-', () => zoomBy(1 / 1.25)), in: button('zoom_in', 'Zoom in', '+', () => zoomBy(1.25)),
  left: button('arrow_rotate_counterclockwise', 'Rotate left', 'Shift+R', () => rotate(-90)), right: button('arrow_rotate_clockwise', 'Rotate right', 'R', () => rotate(90)),
  strip: button('filmstrip', 'Filmstrip', 'T', () => { showStrip = !showStrip; drawStrip(); requestAnimationFrame(layout); }), show: button('slide_play', 'Slide show', 'F5', () => slideshow(!playing)),
  where: button('folder_open', 'Open file location', '', () => api.locate(files[at].path)), remove: button('delete', 'Delete', 'Delete', () => trash()),
};
$('tools').append(tools.out, level, tools.in, tools.left, tools.right, tools.show, tools.strip, tools.where, tools.remove, button('full_screen_maximize', 'Full screen', 'F11', () => fillScreen(!full)));
const drawWindowButtons = (big) => $('winbtns').replaceChildren(...[['minimize', 'subtract', 'Minimize'], ['maximize', ...(big ? ['square_multiple', 'Restore'] : ['maximize', 'Maximize'])], ['close', 'dismiss', 'Close']].map(([a, i, l]) => h('button', { 'aria-label': l, title: l, tabindex: '-1', onclick: () => api.window(a) }, icon(i, 16))));
drawWindowButtons(false);
const previous = h('button', { id: 'previous', class: 'step', 'aria-label': 'Previous', onclick: () => step(-1) }, icon('chevron_left', 24));
const next = h('button', { id: 'next', class: 'step', 'aria-label': 'Next', onclick: () => step(1) }, icon('chevron_right', 24));

// A click leaves the focus where it was. Otherwise the space bar would press the same button again, such as Delete.
addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });

/* ---------- showing a file ---------- */

/** What the window says about the place in the folder. */
function drawPlace() {
  $('count').textContent = `${at + 1} of ${files.length}`;
  previous.hidden = at === 0; next.hidden = at === files.length - 1;
  drawStrip();
}

function show() {
  const f = files[at];
  if (!f) { api.window('close'); return; }
  media?.stop(); media = null;
  $('name').textContent = f.name;
  document.title = f.name;
  turn = 0; fitted = true;
  for (const k of ['in', 'out', 'left', 'right']) tools[k].disabled = !isPicture(f);
  level.disabled = !isPicture(f);
  stage.classList.remove('pan');
  if (!isPicture(f)) {
    pic = null;
    media = player(f, { autoplay: true, fail: () => { if (files[at] === f) problem(f); } });
    media.el.controlsList?.add('nofullscreen');       // the whole viewer fills the screen instead, so the arrow keys keep working
    media.el.addEventListener('ended', () => { if (playing) step(1, true); });
    stage.replaceChildren(kindOf(f) === 'video' ? media.el : h('div', { id: 'song' }, cover(f), h('div', {}, f.name), media.el), previous, next);
  } else {
    const img = h('img', { alt: f.name, draggable: false });
    pic = img;
    const old = [...stage.querySelectorAll(':scope > img')].find((i) => !i.style.visibility);
    img.addEventListener('load', () => { if (pic !== img) return; old?.remove(); img.style.visibility = ''; layout(); });
    img.addEventListener('error', () => {
      if (pic !== img) return;
      // The name can say JPEG while the file holds something else; macOS looks inside.
      if (data.isMac && !img.dataset.again) { img.dataset.again = 1; img.src = fileURL('image', f.path, `?v=${f.mtime}&convert=1`); } else problem(f);
    });
    img.style.visibility = 'hidden';
    // The last picture stays up until the new one is ready, so there is no flash.
    stage.replaceChildren(...[old, img, previous, next].filter(Boolean));
    img.src = source(f);
  }
  drawPlace();
  for (const n of [at + 1, at - 1]) if (files[n] && isPicture(files[n])) new Image().src = source(files[n]);
  if (playing) schedule();
}
function problem(f) {
  pic = null; media = null;
  stage.replaceChildren(h('div', { id: 'problem' }, h('div', {}, `“${f.name}” can’t be shown.`), h('button', { onclick: () => api.open([f.path]).catch(() => {}) }, 'Open in default app')), previous, next);
  if (playing) schedule();
}

function drawStrip() {
  strip.hidden = !showStrip || files.length < 2;
  tools.strip.setAttribute('aria-pressed', !strip.hidden); tools.strip.disabled = files.length < 2;
  if (strip.hidden) return;
  const from = clamp(at - 30, 0, Math.max(0, files.length - 61)), have = new Map([...strip.children].map((el) => [el.dataset.path, el]));
  strip.replaceChildren(...files.slice(from, from + 61).map((f) => {
    const el = have.get(f.path) || h('button', { tabindex: '-1', title: f.name, data: { path: f.path }, onclick: () => { at = files.indexOf(f); show(); } }, h('img', { src: fileURL('thumb', f.path, `?s=128&v=${f.mtime}`), alt: '', draggable: false, loading: 'lazy', onerror: (e) => { e.target.onerror = null; e.target.src = typeIcon(kindOf(f), f.ext); } }), kindOf(f) === 'video' ? icon('play', 16) : null);
    el.classList.toggle('on', f === files[at]);
    return el;
  }));
  strip.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

/* ---------- zoom and position ---------- */

const turned = () => turn % 180 !== 0;
const size = () => (turned() ? [pic.naturalHeight, pic.naturalWidth] : [pic.naturalWidth, pic.naturalHeight]);
function fitZoom() { const [w, hh] = size(); return Math.min(1, (stage.clientWidth - 24) / w, (stage.clientHeight - 24) / hh); }
function layout() {
  if (!pic?.naturalWidth) return;
  if (fitted) { zoom = fitZoom(); x = y = 0; }
  const [w, hh] = size(), mx = Math.max(0, (w * zoom - stage.clientWidth) / 2), my = Math.max(0, (hh * zoom - stage.clientHeight) / 2);
  x = clamp(x, -mx, mx); y = clamp(y, -my, my);
  pic.style.transform = `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${zoom}) translate(-50%, -50%)`;
  pic.style.imageRendering = zoom >= 4 ? 'pixelated' : '';
  stage.classList.toggle('pan', mx > 0 || my > 0);
  level.textContent = fitted ? 'Fit' : `${Math.round(zoom * 100)}%`;
}
function zoomTo(value, cx = 0, cy = 0) {
  if (!pic?.naturalWidth) return;
  const z = clamp(value, Math.min(fitZoom(), 0.1), 16), k = z / zoom;
  x = cx - (cx - x) * k; y = cy - (cy - y) * k; zoom = z; fitted = false;
  if (z <= fitZoom() && k < 1) fitted = true;
  layout();
}
const zoomBy = (k, cx, cy) => zoomTo(zoom * k, cx, cy);
const fit = () => { fitted = true; layout(); };
const rotate = (by) => { if (pic) { turn = (turn + by + 360) % 360; layout(); } };
const fromCentre = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };

const swipe = stepper(60, 500);
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) {        // sideways: pan when zoomed in, else next or previous
    if (stage.classList.contains('pan')) { x -= e.deltaX; layout(); return; }
    const by = swipe(e.deltaX, e.timeStamp);
    if (by) step(by);
    return;
  }
  if (pic) zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.002)), ...fromCentre(e));
}, { passive: false });
stage.addEventListener('dblclick', (e) => {
  if (e.target.closest('button, audio')) return;
  if (e.target.closest('video')) { if (e.target.offsetHeight - e.offsetY > 90) fillScreen(!full); return; }      // not on the controls at the bottom
  if (fitted && zoom < 1) zoomTo(1, ...fromCentre(e)); else if (fitted) zoomTo(2, ...fromCentre(e)); else fit();
});
stage.addEventListener('pointerdown', (e) => {
  if (e.button || !pic || e.target.closest('button')) return;
  const [x0, y0, px, py] = [e.clientX, e.clientY, x, y];
  stage.setPointerCapture(e.pointerId); stage.classList.add('panning');
  const move = (ev) => { x = px + ev.clientX - x0; y = py + ev.clientY - y0; layout(); };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('lostpointercapture', () => { stage.removeEventListener('pointermove', move); stage.classList.remove('panning'); }, { once: true });
});
new ResizeObserver(layout).observe(stage);

/* ---------- moving on ---------- */

function step(by, wrap) {
  const to = at + by;
  if (to < 0 || to >= files.length) { if (!wrap) return; at = 0; } else at = to;
  show();
}
let timer;
/** Videos and songs move on when they end; pictures, and files that can't be shown, after four seconds. */
function schedule() { clearTimeout(timer); if (!media) timer = setTimeout(() => step(1, true), 4000); }
const fillScreen = (on) => api.window(on ? 'fill' : 'unfill');
function slideshow(on) {
  playing = on;
  if (on !== full) fillScreen(on);
  if (on) schedule(); else clearTimeout(timer);
  tools.show.replaceChildren(icon(on ? 'pause' : 'slide_play'));
  requestAnimationFrame(layout);
}
async function trash() {
  const f = files[at];
  if (trash.busy || !f) return;
  trash.busy = true;
  try {
    const { failed } = await api.trash([f.path]);
    if (failed.length) throw new Error(failed[0].message);
    // An arrow key may have moved on in the meantime.
    const i = files.indexOf(f), here = i === at;
    removed.push({ f, at: i }); files.splice(i, 1);
    if (i < at || at === files.length) at--;
    if (here) show(); else drawPlace();
    note(`“${f.name}” was moved to the Trash`);
  } catch (e) { note(e.message); } finally { trash.busy = false; }
}
/** Undoes the last thing done in Exploraá. A file deleted here takes its old place again. */
async function undo() {
  try {
    const what = await api.undo();
    if (!what) return;
    const last = removed.at(-1);
    if (last && await api.describe(last.f.path)) { removed.pop(); at = clamp(last.at, 0, files.length); files.splice(at, 0, last.f); show(); }
    note(`Undid ${what}`);
  } catch (e) { note(e.message); }
}
let noted;
function note(text) { $('count').textContent = text; clearTimeout(noted); noted = setTimeout(() => { if (files[at]) $('count').textContent = `${at + 1} of ${files.length}`; }, 2600); }

const KEYS = {
  ArrowRight: () => step(1), ArrowLeft: () => step(-1), ArrowDown: () => step(1), ArrowUp: () => step(-1), PageDown: () => step(1), PageUp: () => step(-1), Home: () => { at = 0; show(); }, End: () => { at = files.length - 1; show(); },
  '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(1 / 1.25), 0: fit, 1: () => zoomTo(1), z: () => level.click(),
  r: () => rotate(90), t: () => tools.strip.click(), F5: () => slideshow(!playing), F11: () => fillScreen(!full), f: () => fillScreen(!full), Delete: trash,
  Escape: () => { if (playing) slideshow(false); else if (full) fillScreen(false); else api.window('close'); },
  ' ': () => { const v = media?.el; if (v) { if (v.paused) v.play(); else v.pause(); } else if (playing) slideshow(false); else step(1); },
};
addEventListener('keydown', (e) => {
  if (e.altKey || (e.shiftKey && e.key === 'Delete')) return;
  const mod = e.ctrlKey || e.metaKey, key = e.key.length > 1 ? e.key : keyOf(e).toLowerCase();
  if (mod && key === 'c') { e.preventDefault(); api.setClipboard('copy', [files[at].path]).then(() => note('Copied')); return; }
  if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod && key === 'w') { e.preventDefault(); api.window('close'); return; }
  if (mod && (key === 'Backspace' || key === 'd')) { e.preventDefault(); trash(); return; }
  if (mod && !['+', '=', '-', '0'].includes(e.key)) return;
  if (media && e.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); media.el.currentTime += e.key === 'ArrowLeft' ? -10 : 10; return; }
  if (e.key === ' ' && e.target.tagName === 'BUTTON' && !e.target.closest('#strip, .step')) return;
  const run = key === 'r' && e.shiftKey ? () => rotate(-90) : KEYS[key];
  if (run) { e.preventDefault(); e.stopPropagation(); run(); }
}, true);     // before the controls of a video can take the arrow keys for themselves

/** In full screen the buttons and the pointer go away until the mouse moves. */
let idle;
function awake() { document.body.classList.remove('idle'); clearTimeout(idle); if (full) idle = setTimeout(() => document.body.classList.add('idle'), 2200); }
addEventListener('pointermove', awake);
window.exploraa.on('window-state', (s) => {
  drawWindowButtons(s.maximized);
  if (s.fullscreen === full) return;
  full = s.fullscreen;
  root.classList.toggle('fullscreen', full); awake();
  if (!full && playing) slideshow(false);
});
window.exploraa.on('pause', () => { media?.el.pause(); if (playing) slideshow(false); });
window.exploraa.on('command', (id) => { if (id === 'closeTab') api.window('close'); else if (id === 'trash') trash(); else if (id === 'copy') api.setClipboard('copy', [files[at].path]).then(() => note('Copied')); else if (id === 'undo') undo(); });
show();
