// The file list: every layout (icons, list, details, tiles, content), drawn
// virtually so folders with tens of thousands of items stay quick.
import { clamp, debounce, dirname, fileURL, h, icon, isPath, stepper } from './dom.js';
import { fmtDate, fmtSize } from './format.js';
import { iconFor } from './file-icons.js';
import { kindOf, splitName, typeName, WEB_IMAGES } from '../shared/types.js';
import { closeMenus } from './popup.js';
import * as dnd from './dnd.js';

export const MODES = [
  ['xl', 'Extra large icons', 'image'], ['l', 'Large icons', 'image'], ['m', 'Medium icons', 'grid'], ['s', 'Small icons', 'apps_list'],
  ['list', 'List', 'text_bullet_list'], ['details', 'Details', 'table_simple'], ['tiles', 'Tiles', 'layout_row_two'], ['content', 'Content', 'content_view'],
];
export const COLUMNS = {
  name: { label: 'Name', width: 320, text: (e) => e.name }, mtime: { label: 'Date modified', width: 160, text: (e) => fmtDate(e.mtime) },
  type: { label: 'Type', width: 160, text: typeName }, size: { label: 'Size', width: 100, text: (e, app) => sizeText(e, app) },
  btime: { label: 'Date created', width: 160, text: (e) => fmtDate(e.btime) }, folder: { label: 'Folder', width: 260, text: (e, app) => app.pretty(dirname(e.path)) },
  origin: { label: 'Original location', width: 260, text: (e, app) => (e.origin ? app.pretty(dirname(e.origin)) : 'Unknown') }, deleted: { label: 'Date deleted', width: 160, text: (e) => fmtDate(e.deleted) },
};
const sizeText = (e, app) => (e.isDir ? (app.settings.folderSizes && app.sizes.has(e.path) ? fmtSize(app.sizes.get(e.path)) : '') : fmtSize(e.size));

const PAD = 8;
const CELL = { xl: [272, 304, 256], l: [128, 146, 96], m: [104, 102, 48], s: [240, 26, 16], list: [260, 26, 16], tiles: [264, 66, 48], content: [0, 64, 40], details: [0, 32, 16] };
const noThumb = new Set();

export class FileView {
  constructor(app) {
    this.app = app;
    this.nodes = new Map();
    this.columnsEl = h('div', { class: 'columns' });
    this.canvas = h('div', { class: 'canvas' });
    this.emptyEl = h('div', { class: 'empty' });
    this.el = h('div', { class: 'files', tabindex: '0', role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': 'Files' }, this.columnsEl, this.canvas, this.emptyEl);
    this.el.addEventListener('scroll', () => { this.tab.scroll = [this.el.scrollLeft, this.el.scrollTop]; this.paint(); });
    new ResizeObserver(() => { if (this.tab && this.el.clientWidth && (this.el.clientWidth !== this.width || this.el.clientHeight !== this.height)) { this.layout(); this.paint(); } else if (this.tab) this.paint(); }).observe(this.el);
    this.pointer();
    this.dropping();
    this.measureFolders = debounce(() => this.app.measureVisible([...this.nodes.keys()]), 250);
  }

  /** Shows a tab. `keep` means the same folder was refreshed: don't move the scroll position. */
  show(tab, { keep = false } = {}) {
    const same = this.tab === tab;
    if (!same || !keep) { this.cancelRename(); this.clearNodes(); }
    this.tab = tab;
    this.index = new Map(tab.items.map((e, i) => [e.path, i]));
    this.layout();
    if (!keep || !same) this.el.scrollTo(...(tab.scroll || [0, 0]));
    this.paint(true);
  }
  clearNodes() { for (const n of this.nodes.values()) n.remove(); this.nodes.clear(); }

  get mode() { return this.tab.view.mode; }
  get shut() { return this.tab.shut; }          // folded groups
  get columns() { return this.app.columnsFor(this.tab); }

  /* ----- geometry ----- */

  layout() {
    const { mode } = this;
    const s = this.app.settings;
    this.width = this.el.clientWidth; this.height = this.el.clientHeight;
    let [cw, ch, pic] = CELL[mode];
    if (mode === 'details' && s.compact) ch = 24;
    if ((mode === 's' || mode === 'list') && !s.compact) ch = 28;
    this.pic = pic;
    this.el.className = `files m-${mode}${s.showCheckboxes ? ' checks' : ''}${this.el.classList.contains('keys') ? ' keys' : ''}`;
    this.columnsEl.hidden = mode !== 'details';
    const n = this.tab.items.length;
    const head = mode === 'details' ? 30 : 0;
    const inner = Math.max(120, this.width - 2 * PAD);
    if (mode === 'details') {
      cw = Math.max(this.columns.reduce((a, c) => a + c.width, 0) + 14, this.width - 2 * PAD);
      this.drawColumns();
    } else if (mode === 'content') cw = inner;
    const vertical = mode === 'list';     // fills columns first and scrolls sideways
    this.w = cw; this.h = ch; this.vertical = vertical;
    this.x = new Float64Array(n); this.y = new Float64Array(n);
    this.heads = [];
    const groups = this.tab.groups || [{ label: '', start: 0, count: n }];
    let across = 0, down = PAD;
    if (vertical) {
      const rows = Math.max(1, Math.floor((this.el.clientHeight - 2 * PAD - 12 - (this.tab.groups ? 34 : 0)) / ch));
      across = PAD;
      for (const g of groups) {
        const shut = this.shut.has(g.label);
        if (g.label) this.heads.push({ ...g, x: across, y: PAD, shut });
        const top = PAD + (g.label ? 34 : 0);
        for (let i = 0; i < g.count; i++) {
          this.x[g.start + i] = shut ? -1e6 : across + Math.floor(i / rows) * cw;
          this.y[g.start + i] = top + (i % rows) * ch;
        }
        across += Math.max(1, shut ? 1 : Math.ceil(g.count / rows)) * cw;
      }
      this.canvas.style.cssText = `width:${across + PAD}px;height:${PAD + (this.tab.groups ? 34 : 0) + rows * ch}px`;
    } else {
      const per = mode === 'details' || mode === 'content' ? 1 : Math.max(1, Math.floor(inner / cw));
      const gap = per > 1 && mode !== 's' ? Math.min(24, (inner - per * cw) / per) : 0;
      this.per = per;
      for (const g of groups) {
        const shut = this.shut.has(g.label);
        if (g.label) { this.heads.push({ ...g, x: 6, y: down, shut }); down += 34; }
        for (let i = 0; i < g.count; i++) {
          this.x[g.start + i] = PAD + (i % per) * (cw + gap);
          this.y[g.start + i] = shut ? -1e6 : down + Math.floor(i / per) * ch;
        }
        if (!shut) down += Math.ceil(g.count / per) * ch + (g.label ? 10 : 0);
      }
      // Always leave free space at the end, so there is somewhere to right-click or drop.
      this.canvas.style.cssText = `width:${mode === 'details' ? cw + 2 * PAD : inner}px;height:${Math.max(down + 48, this.el.clientHeight - head)}px`;
    }
    this.headHeight = head;
  }

  visible() {
    const pad = 200;
    const x0 = this.el.scrollLeft - pad, x1 = this.el.scrollLeft + this.el.clientWidth + pad;
    const y0 = this.el.scrollTop - pad, y1 = this.el.scrollTop + this.el.clientHeight + pad;
    const out = [];
    const main = this.vertical ? this.x : this.y, [a, b, size] = this.vertical ? [x0, x1, this.w] : [y0, y1, this.h];
    const n = main.length;
    if (!this.shut.size) {              // positions only grow: jump to the first visible one
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (main[mid] + size < a) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < n && main[i] <= b; i++) out.push(i);
    } else for (let i = 0; i < n; i++) if (main[i] + size >= a && main[i] <= b) out.push(i);
    return out;
  }

  /* ----- drawing ----- */

  paint(rebuild = false) {
    if (!this.tab) return;
    const { items, selected } = this.tab;
    const want = new Set();
    for (const i of this.visible()) {
      const e = items[i];
      if (!e) continue;             // the list just changed and is about to be laid out again
      want.add(e.path);
      let node = this.nodes.get(e.path);
      if (node && (node.entry !== e || node.mode !== this.mode || rebuild) && !node.renaming) {
        if (node.mode !== this.mode || node.stamp !== this.stamp(e)) { node.remove(); node = null; } else node.entry = e;
      }
      if (!node) { node = this.build(e); this.nodes.set(e.path, node); this.canvas.append(node); }
      node.style.transform = `translate(${this.x[i]}px,${this.y[i]}px)`;
      node.style.width = `${this.w}px`; node.style.height = `${this.h - 2}px`;
      this.mark(node, e, selected);
    }
    for (const [p, node] of this.nodes) if (!want.has(p) && !node.renaming) { node.remove(); this.nodes.delete(p); }
    this.canvas.querySelectorAll('.group').forEach((g) => g.remove());
    for (const g of this.heads) {
      this.canvas.append(h('button', { class: `group${g.shut ? ' shut' : ''}`, tabindex: '-1', style: { transform: `translate(${g.x - 6}px,${g.y}px)` }, 'aria-expanded': String(!g.shut), onclick: () => this.toggleGroup(g.label) },
        icon('chevron_right', 12), g.label, h('span', {}, `(${g.count})`)));
    }
    const { message } = this.tab;
    this.emptyEl.hidden = items.length > 0 || !message;
    if (!this.emptyEl.hidden) this.emptyEl.replaceChildren(...[message].flat());
    if (this.app.settings.folderSizes) this.measureFolders();
  }

  toggleGroup(label) { if (this.shut.has(label)) this.shut.delete(label); else this.shut.add(label); this.layout(); this.paint(); }

  stamp(e) {
    const s = this.app.settings;
    return [e.mtime, e.size, e.isDir, e.link, e.broken, s.showExtensions, this.tab.search?.text ? 1 : 0, this.mode === 'details' ? this.columns.map((c) => c.id + c.width).join() : '', e.isDir ? this.app.sizes.get(e.path) : ''].join('|');
  }

  mark(node, e, selected = this.tab.selected) {
    const sel = selected.has(e.path);
    node.classList.toggle('sel', sel);
    node.setAttribute('aria-selected', String(sel));
    node.classList.toggle('focus', this.tab.focus === e.path);
    node.classList.toggle('cut', this.app.clip.mode === 'cut' && this.app.clip.set.has(e.path));
  }
  refreshMarks() { for (const [, n] of this.nodes) this.mark(n, n.entry); }

  displayName(e) {
    if (this.app.settings.showExtensions || e.isDir || !e.ext) return e.name;
    return splitName(e.name)[0];
  }

  picture(e) {
    const px = this.pic;
    const box = h('span', { class: 'pic', style: { width: `${px}px`, height: `${px}px` } });
    const img = h('img', { src: iconFor(e, px, this.app.knownByPath), alt: '', draggable: false });
    img.width = px; img.height = px;
    box.append(img);
    const kind = kindOf(e);
    const stamp = `&v=${Math.round(e.mtime)}`;
    const key = `${e.path}|${e.mtime}`;
    let src = null;
    if (kind === 'app' && this.app.isMac) src = fileURL('icon', e.path, `?${stamp}`);
    else if (px >= 40 && !e.isDir && !noThumb.has(key) && (this.app.isMac ? kind !== 'file' && kind !== 'archive' : ['image', 'pdf'].includes(kind))) {
      src = fileURL('thumb', e.path, `?s=${px * Math.min(2, Math.ceil(devicePixelRatio))}${stamp}`);
    }
    if (src) {
      const pic = new Image();
      pic.draggable = false; pic.alt = '';
      const done = () => {
        if (kind !== 'app') pic.classList.add('photo'); else { pic.width = px; pic.height = px; }
        img.replaceWith(pic);
        if (kind === 'video' && px >= 48) box.append(h('span', { class: 'play' }, icon('play', px > 60 ? 20 : 12)));
      };
      pic.onload = done;
      pic.onerror = () => {
        // The system had no thumbnail; browsers can still draw common pictures directly.
        if (kind === 'image' && WEB_IMAGES.has(e.ext) && e.size < 8e6 && !pic.src.startsWith('exploraa://file')) pic.src = fileURL('file', e.path, `?${stamp}`);
        else noThumb.add(key);
      };
      pic.src = src;
    }
    if (e.link) box.append(h('span', { class: 'badge' }, icon(e.broken ? 'error_circle' : 'link', px > 40 ? 14 : 8)));
    return box;
  }

  build(e) {
    const { mode, app } = this;
    const name = () => h('span', { class: 'name' }, this.displayName(e));
    const kids = [h('span', { class: 'check' }, icon('checkmark', 12))];
    if (mode === 'details') {
      for (const c of this.columns) {
        const cell = h('span', { class: `cell c-${c.id}`, style: { width: `${c.width}px` } });
        if (c.id === 'name') cell.append(this.picture(e), name()); else cell.append(COLUMNS[c.id].text(e, app));
        kids.push(cell);
      }
    } else if (mode === 'tiles') kids.push(this.picture(e), h('span', { class: 'text' }, name(), h('div', { class: 'sub' }, typeName(e)), h('div', { class: 'sub' }, sizeText(e, app))));
    else if (mode === 'content') {
      kids.push(this.picture(e), h('span', { class: 'text' }, name(), h('div', { class: 'sub' }, this.tab.search?.text || this.tab.loc === 'gallery:' ? app.pretty(dirname(e.path)) : typeName(e))),
        h('span', { class: 'side' }, h('div', {}, `Modified: ${fmtDate(e.mtime)}`), h('div', {}, sizeText(e, app) ? `Size: ${sizeText(e, app)}` : '')));
    } else kids.push(this.picture(e), name());
    const node = h('div', { class: `item${e.hidden ? ' faded' : ''}`, role: 'option', title: this.tip(e) }, kids);
    node.entry = e; node.mode = mode; node.stamp = this.stamp(e);
    return node;
  }
  tip(e) { return [e.name, `Type: ${typeName(e)}`, e.size !== null && !e.isDir ? `Size: ${fmtSize(e.size)}` : '', `Modified: ${fmtDate(e.mtime)}`].filter(Boolean).join('\n'); }

  updateSize(p) {
    const node = this.nodes.get(p);
    if (!node || node.renaming) return;
    const fresh = this.build(node.entry);
    fresh.style.cssText = node.style.cssText; this.mark(fresh, node.entry);
    node.replaceWith(fresh); this.nodes.set(p, fresh);
  }

  drawColumns() {
    const { sort, desc } = this.tab.view;
    this.columnsEl.replaceChildren(...this.columns.map((c) => {
      const grip = h('span', { class: 'grip' });
      const col = h('div', { class: 'col', style: { width: `${c.width}px` }, role: 'columnheader', 'aria-sort': sort === c.id ? (desc ? 'descending' : 'ascending') : undefined },
        h('span', { class: 'name' }, COLUMNS[c.id].label), sort === c.id ? icon(desc ? 'chevron_down' : 'chevron_up', 10) : null, grip);
      col.onclick = (e) => { if (e.target !== grip) this.app.sortBy(c.id, sort === c.id ? !desc : c.id === 'mtime' || c.id === 'size' || c.id === 'btime' || c.id === 'deleted'); };
      grip.onpointerdown = (e) => {
        e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId);
        const x0 = e.clientX, w0 = c.width;
        let queued = false;
        grip.onpointermove = (ev) => {
          this.app.resizeColumn(c.id, clamp(w0 + ev.clientX - x0, 50, 1200));
          // Redraw rows, not the header: replacing the grip would end the drag.
          col.style.width = `${this.app.columnsFor(this.tab).find((k) => k.id === c.id).width}px`;
          if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; const w = `${col.style.width}`; for (const n of this.nodes.values()) { const cell = n.querySelector(`.c-${c.id}`); if (cell) cell.style.width = w; } }); }
        };
        grip.onlostpointercapture = () => { grip.onpointermove = null; this.app.saveColumns(); this.layout(); this.paint(true); };
      };
      grip.ondblclick = (e) => { e.stopPropagation(); this.app.resizeColumn(c.id, this.bestWidth(c.id)); this.app.saveColumns(); this.layout(); this.paint(true); };
      return col;
    }));
    this.columnsEl.oncontextmenu = (e) => { e.preventDefault(); this.app.columnMenu(e.clientX, e.clientY); };
  }
  bestWidth(id) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = getComputedStyle(this.el).font;
    const sample = this.tab.items.length > 5000 ? this.tab.items.slice(0, 5000) : this.tab.items;
    const longest = sample.reduce((w, e) => Math.max(w, ctx.measureText(COLUMNS[id].text(e, this.app)).width), 60);
    return clamp(Math.ceil(longest) + (id === 'name' ? 48 : 22), 60, 900);
  }

  /* ----- selection ----- */

  changed() { this.refreshMarks(); this.app.selectionChanged(); }
  select(paths, { focus, reveal = true } = {}) {
    const t = this.tab;
    t.selected = new Set(paths.filter((p) => this.index.has(p)));
    t.focus = t.anchor = focus ?? paths[0] ?? t.focus;
    if (reveal && t.focus && t.selected.size) this.reveal(t.focus);
    this.changed();
  }
  range(from, to) {
    const [a, b] = [this.index.get(from) ?? 0, this.index.get(to) ?? 0].sort((x, y) => x - y);
    return this.tab.items.slice(a, b + 1).map((e) => e.path);
  }
  pick(p, { toggle, extend }) {
    const t = this.tab;
    if (extend) { t.selected = new Set([...(toggle ? t.selected : []), ...this.range(t.anchor ?? t.items[0].path, p)]); t.focus = p; } else if (toggle) {
      if (t.selected.has(p)) t.selected.delete(p); else t.selected.add(p);
      t.focus = t.anchor = p;
    } else { t.selected = new Set([p]); t.focus = t.anchor = p; }
    this.changed();
  }
  reveal(p) {
    const i = this.index.get(p);
    if (i === undefined) return;
    if (this.shut.size && (this.x[i] < 0 || this.y[i] < 0)) { this.shut.delete(this.tab.groups.find((g) => i >= g.start && i < g.start + g.count).label); this.layout(); }
    const { el } = this;
    const top = this.headHeight;
    if (this.y[i] < el.scrollTop) el.scrollTop = this.y[i] - 4;
    else if (this.y[i] + this.h > el.scrollTop + el.clientHeight - top) el.scrollTop = this.y[i] + this.h - el.clientHeight + top + 4;
    if (this.vertical || this.mode !== 'details') {
      if (this.x[i] < el.scrollLeft) el.scrollLeft = this.x[i] - PAD;
      else if (this.x[i] + this.w > el.scrollLeft + el.clientWidth) el.scrollLeft = this.x[i] + this.w - el.clientWidth + PAD;
    }
    this.paint();
  }

  /** Moves the keyboard focus. Returns false when the key isn't ours. */
  moveFocus(key, { extend, toggle }) {
    const { items } = this.tab;
    if (!items.length) return true;
    const n = items.length;
    const cur = this.index.get(this.tab.focus);
    let i = cur ?? -1;
    const page = Math.max(1, Math.floor((this.vertical ? this.el.clientWidth / this.w : (this.el.clientHeight - this.headHeight) / this.h)) - 1);
    const folded = (j) => (this.vertical ? this.x : this.y)[j] < -1e5;
    const near = (from, dir) => { let j = from; while (j >= 0 && j < n && folded(j)) j += dir; return j >= 0 && j < n ? j : Math.max(0, i); };      // past folded groups
    const lineStep = (dir) => {      // to the nearest item on the next line, whatever the grouping
      const [main, cross] = this.vertical ? [this.x, this.y] : [this.y, this.x];
      let j = i;
      while (j >= 0 && j < n && (main[j] === main[i] || folded(j))) j += dir;
      if (j < 0 || j >= n) return i;
      let best = j;
      for (const line = main[j]; j >= 0 && j < n && main[j] === line; j += dir) if (Math.abs(cross[j] - cross[i]) < Math.abs(cross[best] - cross[i])) best = j;
      return best;
    };
    if (cur === undefined && !['End', 'Home'].includes(key)) i = near(0, 1);
    else {
      const alongKeys = this.vertical ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 };
      const lineKeys = this.vertical ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
      if (key === 'Home') i = near(0, 1);
      else if (key === 'End') i = near(n - 1, -1);
      else if (key in alongKeys) { if (this.per === 1 && !this.vertical) return true; i = near(i + alongKeys[key], alongKeys[key]); } else if (key in lineKeys) i = lineStep(lineKeys[key]);
      else if (key === 'PageDown' || key === 'PageUp') for (let k = 0; k < page; k++) i = lineStep(key === 'PageDown' ? 1 : -1);
      else return false;
    }
    const p = items[i].path;
    this.el.classList.add('keys');
    if (toggle && !extend) { this.tab.focus = p; this.refreshMarks(); } else this.pick(p, { extend, toggle: toggle && extend });
    this.reveal(p);
    return true;
  }

  typeAhead(ch) {
    const now = Date.now();
    this.typed = now - (this.typedAt || 0) > 900 ? ch : this.typed + ch;
    this.typedAt = now;
    const { items } = this.tab;
    const text = this.typed.toLowerCase();
    const cycling = [...text].every((c) => c === text[0]);
    const needle = cycling ? text[0] : text;
    const start = (this.index.get(this.tab.focus) ?? -1) + (cycling ? 1 : 0);
    for (let k = 0; k < items.length; k++) {
      const e = items[(Math.max(0, start) + k) % items.length];
      if (e.name.toLowerCase().startsWith(needle)) { this.pick(e.path, {}); this.reveal(e.path); this.el.classList.add('keys'); return; }
    }
  }

  /* ----- mouse ----- */

  pointer() {
    const { el, app } = this;
    const itemAt = (e) => e.target.closest?.('.item');
    const zoom = stepper(40, 250);
    let suppressMenu = false;
    el.addEventListener('mousedown', (e) => {
      if (e.target.closest('.rename')) return;
      if (e.target.closest('.columns, .group')) return;
      this.commitRename();
      closeMenus();
      el.classList.remove('keys');
      const node = itemAt(e);
      if (e.button === 1) { e.preventDefault(); if (node?.entry.isDir) app.openTab(node.entry.path, { background: true }); return; }
      if (e.button === 3 || e.button === 4) return;
      el.focus({ preventScroll: true });
      const macMenuClick = e.ctrlKey && e.button === 0 && app.isMac;
      suppressMenu = macMenuClick && app.settings.ctrlClick === 'select';
      if (e.button !== 0 || (macMenuClick && !suppressMenu)) return;
      const toggle = e.ctrlKey || e.metaKey, extend = e.shiftKey;
      if (!node) {
        if (e.offsetX > el.clientWidth + el.scrollLeft && e.target === el) return;     // scrollbar
        if (!toggle && !extend) { this.tab.selected = new Set(); this.changed(); }
        this.marquee(e, toggle || extend);
        return;
      }
      const p = node.entry.path;
      if (e.target.closest('.check')) { this.pick(p, { toggle: true }); return; }
      const was = this.tab.selected.has(p);
      const cell = e.target.closest('.cell');
      // In Details, the empty part of a row starts a selection box unless the row is already selected.
      node.draggable = was || !cell || (cell.classList.contains('c-name') && !!e.target.closest('.name, .pic'));
      if (extend || !was) this.pick(p, { toggle, extend });
      if (!node.draggable) this.marquee(e, toggle || extend);
      const up = (ev) => {
        if (ev.button !== 0 || this.dragged) return;
        if (was && !extend) this.pick(p, { toggle });
        if (app.settings.singleClick && !toggle && !extend && itemAt(ev) === this.nodes.get(p)) app.openEntries([node.entry]);
      };
      this.dragged = false;
      // Replaces the last one: macOS keeps the mouse-up of a drag to itself, so it may still be waiting.
      removeEventListener('mouseup', this.up); this.up = up;
      addEventListener('mouseup', up, { once: true });
    });
    el.addEventListener('dblclick', (e) => {
      const node = itemAt(e);
      if (!node || e.target.closest('.rename, .check') || app.settings.singleClick || e.shiftKey || e.ctrlKey || e.metaKey) return;
      app.openEntries([node.entry]);
    });
    el.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.rename, .columns')) return;
      e.preventDefault();
      if (suppressMenu && e.ctrlKey) return;
      const node = itemAt(e);
      if (node && !this.tab.selected.has(node.entry.path)) this.pick(node.entry.path, {});
      else if (!node) { this.tab.selected = new Set(); this.changed(); }
      app.contextMenu(e.clientX, e.clientY);
    });
    el.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) {
        if (this.vertical && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); }
        return;
      }
      e.preventDefault();
      const by = zoom(e.deltaY, e.timeStamp);
      if (!by) return;
      const order = ['content', 'tiles', 'details', 'list', 's', 'm', 'l', 'xl'];
      const i = order.indexOf(this.mode);
      const next = order[clamp(i - by, 0, order.length - 1)];
      if (next !== this.mode) app.setView({ mode: next });
    }, { passive: false });
    el.addEventListener('dragstart', (e) => {
      const node = itemAt(e);
      if (!node) return e.preventDefault();
      this.dragged = true;
      dnd.begin(e, app.selection().map((x) => x.path), app.isMac);
    });
  }

  marquee(down, add) {
    const { el, canvas } = this;
    const base = add ? new Set(this.tab.selected) : new Set();
    const point = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const [x0, y0] = point(down);
    let box = null, last = down, timer = null;
    const draw = () => {
      const [x, y] = point(last);
      if (!box) {
        if (Math.hypot(x - x0, y - y0) < 5) return;
        box = h('div', { class: 'marquee' }); canvas.append(box); this.dragged = true;
      }
      const [l, t, r, b] = [Math.max(0, Math.min(x0, x)), Math.max(0, Math.min(y0, y)), Math.min(canvas.offsetWidth, Math.max(x0, x)), Math.min(canvas.offsetHeight, Math.max(y0, y))];
      Object.assign(box.style, { left: `${l}px`, top: `${t}px`, width: `${Math.max(0, r - l)}px`, height: `${Math.max(0, b - t)}px` });
      const sel = new Set(base);
      const { items } = this.tab;
      for (let i = 0; i < items.length; i++) if (this.x[i] < r && this.x[i] + this.w > l && this.y[i] < b && this.y[i] + this.h > t) sel.add(items[i].path);
      this.tab.selected = sel;
      if (sel.size && !sel.has(this.tab.focus)) this.tab.focus = this.tab.anchor = [...sel].at(-1);
      this.refreshMarks(); this.app.selectionChanged();
    };
    let queued = false;
    const move = (e) => {
      last = e;
      if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); }
      timer ||= setInterval(() => {
        const r = el.getBoundingClientRect();
        const dy = last.clientY < r.top + 20 ? -14 : last.clientY > r.bottom - 20 ? 14 : 0, dx = last.clientX < r.left + 10 ? -14 : last.clientX > r.right - 10 ? 14 : 0;
        if (box && (dx || dy)) { el.scrollBy(dx, dy); draw(); }
      }, 30);
    };
    const up = () => { removeEventListener('mousemove', move); clearInterval(timer); if (queued) draw(); box?.remove(); };
    addEventListener('mousemove', move);
    addEventListener('mouseup', up, { once: true });
  }

  dropping() {
    const { el } = this;
    let over = null, scroll = null;
    const clear = () => { over?.classList.remove('drop'); over = null; el.classList.remove('dropping'); clearInterval(scroll); scroll = null; dnd.hint(); };
    const target = (e) => {
      const node = e.target.closest?.('.item');
      if (node?.entry.isDir && !dnd.dragging().includes(node.entry.path)) return [node, node.entry.path];
      return [null, isPath(this.tab.loc) && !this.tab.search?.text ? this.tab.loc : null];
    };
    el.addEventListener('dragover', (e) => {
      const [node, dir] = target(e);
      const effect = dir && dnd.effect(e, dir, !node);
      if (node !== over) { over?.classList.remove('drop'); over = node; }
      el.classList.toggle('dropping', !node && !!effect);
      const r = el.getBoundingClientRect(), d = e.clientY < r.top + 40 ? -16 : e.clientY > r.bottom - 40 ? 16 : 0;
      if (d && !scroll) scroll = setInterval(() => el.scrollBy(0, d), 30); else if (!d) { clearInterval(scroll); scroll = null; }
      if (!effect) { dnd.hint(); return; }
      node?.classList.add('drop');
      dnd.accept(e, effect, dir, this.app);
    });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) clear(); });
    el.addEventListener('drop', (e) => { const [node, dir] = target(e); clear(); e.preventDefault(); if (dir) dnd.drop(e, dir, this.app, !node); });
  }

  /* ----- rename in place ----- */

  startRename(p, { whole = false } = {}) {
    this.cancelRename();
    this.reveal(p);
    const node = this.nodes.get(p);
    if (!node) return;
    const e = node.entry, label = node.querySelector('.name');
    const wrap = ['xl', 'l', 'm'].includes(this.mode);
    const input = h(wrap ? 'textarea' : 'input', { class: 'rename', 'aria-label': 'New name', spellcheck: false, rows: wrap ? '1' : undefined });
    input.value = e.name;
    const fit = () => { if (wrap) { input.style.height = '0'; input.style.height = `${input.scrollHeight + 2}px`; } };
    label.hidden = true;
    label.after(input);
    node.renaming = true; node.draggable = false;
    node.style.zIndex = 2;
    fit(); input.focus();
    input.setSelectionRange(0, whole || e.isDir || e.pkg ? (e.pkg ? splitName(e.name)[0].length : e.name.length) : splitName(e.name)[0].length);
    let ended = false;
    const finish = async (save, next) => {
      if (ended) return;
      ended = true; this.renaming = null;
      const value = input.value.replace(/[\r\n]+/g, ' ').trim();
      input.remove(); label.hidden = false; node.renaming = false; node.style.zIndex = '';
      if (document.activeElement === document.body) this.el.focus({ preventScroll: true });
      const target = save && next ? this.tab.items[(this.index.get(p) ?? 0) + next]?.path : null;
      if (save && value && value !== e.name) await this.app.renameTo(e, value, !target);
      else this.app.afterRename();
      if (target && this.index.has(target)) { this.pick(target, {}); this.startRename(target); }
    };
    this.renaming = finish;
    input.addEventListener('input', fit);
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } else if (ev.key === 'Tab') { ev.preventDefault(); finish(true, ev.shiftKey ? -1 : 1); } else this.app.editingKeys(ev);
    });
    input.addEventListener('blur', () => { if (document.hasFocus()) finish(true); });
  }
  commitRename() { this.renaming?.(true); }
  cancelRename() { this.renaming?.(false); }
}
