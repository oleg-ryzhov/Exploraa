// Drag and drop between folders, tabs, windows and other apps.
import { basename, dirname, h } from './dom.js';
import { fmtCount } from './format.js';

let current = [];      // paths being dragged from this window
let last = [];         // the same, until something is dropped or a button goes down
export const dragging = () => current;

export function begin(e, paths, native) {
  current = last = paths;
  document.body.classList.add('dragging');
  if (native) {        // hands real files to macOS, so they can be dropped on any app
    e.preventDefault();
    window.exploraa.drag(paths);
    return;
  }
  const ghost = h('div', { class: 'drag-ghost' }, paths.length === 1 ? basename(paths[0]) : fmtCount(paths.length));
  document.body.append(ghost);
  e.dataTransfer.effectAllowed = 'all';
  e.dataTransfer.setData('application/x-exploraa', '1');
  e.dataTransfer.setDragImage(ghost, -12, 10);
  setTimeout(() => ghost.remove());
}
const forget = () => { current = []; document.body.classList.remove('dragging'); hint(); };
const finish = () => { forget(); last = []; };
addEventListener('dragend', finish);
// macOS doesn't tell when a drag of ours ended in another app. It must be over once the mouse moves here
// with no button down, or that app takes over.
addEventListener('mousemove', (e) => { if (current.length && !e.buttons) forget(); }, true);
addEventListener('blur', forget);
addEventListener('mousedown', finish, true);
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); finish(); });

const volume = (p) => /^\/Volumes\/[^/]+/.exec(p)?.[0] || '/';

/** Same rules as Windows: move on the same disk, copy to another; Ctrl copies, Shift moves. */
export function effect(e, dir, background = false) {
  const files = e.dataTransfer.types.includes('Files');
  if (!current.length && !files) return null;
  if (current.some((p) => dir === p || dir.startsWith(`${p}/`))) return null;
  const forced = e.ctrlKey || e.altKey ? 'copy' : e.shiftKey ? 'move' : null;
  if (current.length && background && !forced && current.every((p) => dirname(p) === dir)) return null;
  // Files from other apps are copied unless Shift is held, so their originals stay safe.
  return forced || (current.length && current.every((p) => volume(p) === volume(dir)) ? 'move' : 'copy');
}

export function accept(e, kind, dir, app) {
  e.preventDefault(); e.stopPropagation();
  // macOS offers native drags as copies only; the label and result still follow the real action.
  e.dataTransfer.dropEffect = e.dataTransfer.types.includes('application/x-exploraa') ? kind : 'copy';
  hint(e, `${kind === 'copy' ? '+ Copy' : '→ Move'} to ${app.title(dir)}`);
}

/** On a drop, finds out if these are the files dragged from here or others from another app. Returns the paths of the latter. */
export function received(e) {
  const { files, types } = e.dataTransfer, outside = [...files].map((f) => window.exploraa.pathOf(f)).filter(Boolean);
  // Accents may come back written differently (é as one character or two), so compare them in one form.
  // If no path comes along at all, only words or a link dragged from somewhere are surely not ours.
  const ours = new Set(last.map((p) => p.normalize()));
  current = (outside.length ? outside.every((p) => ours.has(p.normalize())) : types.includes('application/x-exploraa') || !types.some((t) => t.startsWith('text/'))) ? last : [];
  return outside;
}

export function drop(e, dir, app, background) {
  e.stopPropagation();
  const outside = received(e);
  const kind = effect(e, dir, background);
  const paths = current.length ? current : outside;
  finish();
  if (kind && paths.length) app.transfer(kind, paths, dir);
}

let hintEl = null;
export function hint(e, text) {
  if (!e) { hintEl?.remove(); hintEl = null; return; }
  if (!hintEl) { hintEl = h('div', { class: 'drag-hint' }); document.body.append(hintEl); }
  hintEl.textContent = text;
  hintEl.style.left = `${Math.min(innerWidth - hintEl.offsetWidth - 8, e.clientX + 16)}px`;
  hintEl.style.top = `${Math.min(innerHeight - 34, e.clientY + 22)}px`;
}

/** Makes any element (sidebar entry, tab, address part) accept files. */
export function target(el, getDir, app, { hover } = {}) {
  let timer = null;
  const clear = () => { el.classList.remove('drop'); clearTimeout(timer); timer = null; hint(); };
  el.addEventListener('dragover', (e) => {
    if (hover && !timer && (current.length || e.dataTransfer.types.includes('Files'))) timer = setTimeout(hover, 700);
    const dir = getDir();
    const kind = dir === 'trash:' ? (current.length ? 'trash' : null) : dir?.startsWith('/') ? effect(e, dir) : null;
    if (!kind) return;
    el.classList.add('drop');
    if (kind === 'trash') { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = e.dataTransfer.types.includes('application/x-exploraa') ? 'move' : 'copy'; hint(e, '→ Move to Trash'); } else accept(e, kind, dir, app);
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) clear(); });
  el.addEventListener('drop', (e) => {
    clear(); e.preventDefault();
    const dir = getDir();
    if (dir === 'trash:') received(e);
    if (dir === 'trash:' && current.length) { const paths = current; e.stopPropagation(); finish(); app.trash(paths); } else if (dir?.startsWith('/')) drop(e, dir, app);
  });
}
