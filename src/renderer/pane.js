// The preview and details pane on the right. It keeps whatever width you give it.
import { api, clamp, dirname, fileURL, h, splitter } from './dom.js';
import { fmtCount, fmtLongDate, fmtSize } from './format.js';
import { iconFor } from './file-icons.js';
import { player } from './player.js';
import { WEB_IMAGES, isMedia, kindOf, typeName } from '../shared/types.js';

const TEXT = new Set(['text', 'code']);

export class SidePane {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('sidepane');
    this.split = document.getElementById('split-right');
    const width = (w) => { app.settings.paneWidth = this.fit(Math.round(w)); this.el.style.width = `${app.settings.paneWidth}px`; };
    splitter(this.split, { start: () => this.el.offsetWidth, move: (from, dx) => width(from - dx), end: () => app.set({ paneWidth: app.settings.paneWidth }), reset: () => app.set({ paneWidth: 340 }) });
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  /** The pane may take most of the window, but the files always keep some room. */
  fit(w) { const s = this.app.settings; return clamp(w, 200, Math.max(200, innerWidth - (s.showSidebar ? s.sidebarWidth : 0) - 260)); }
  /** A small window shows a narrower pane; the width you chose comes back with the room for it. */
  resize() {
    const { sidePane, paneWidth } = this.app.settings;
    this.el.hidden = this.split.hidden = !sidePane;
    this.el.style.width = `${this.fit(paneWidth)}px`;
  }

  update() {
    const { app } = this, { sidePane } = app.settings;
    if (!sidePane) { this.key = null; this.stop(); this.el.replaceChildren(); return; }
    const sel = app.selection();
    // The same file with the same date keeps its preview, so a refresh never restarts a video.
    const key = `${sidePane}|${sel.length === 1 ? `${sel[0].path}|${sel[0].mtime}|${sel[0].size}` : sel.map((e) => e.path).join('\n') || `${app.tab.loc}|${app.tab.items.length}`}|${sel.length > 1 ? '' : app.sizes.get(sel[0]?.path) ?? ''}`;
    if (key === this.key) return;
    this.key = key;
    this.stop();
    const current = () => this.key === key;
    if (sidePane === 'details') this.details(sel, current);
    else if (sel.length === 1) this.preview(sel[0], current);
    else this.el.replaceChildren(h('div', { class: 'pane-stage' }, h('p', { class: 'pane-empty' }, sel.length ? `${fmtCount(sel.length)} selected` : 'Select a file to preview.')));
  }
  stop() { this.media?.stop(); this.media = null; }

  preview(e, current) {
    const kind = kindOf(e), stage = h('div', { class: 'pane-stage' }), url = fileURL('file', e.path, `?v=${e.mtime}`);
    const picture = () => fileURL('thumb', e.path, `?s=1024&v=${e.mtime}`);
    const fallback = () => {
      if (!current()) return;
      stage.classList.add('photo');
      const img = h('img', { src: iconFor(e, 96, this.app.knownByPath), alt: '', style: { width: '96px' } });
      stage.replaceChildren(h('div', { class: 'pane-empty' }, img, h('p', {}, e.isDir || e.broken ? '' : 'No preview available.')));
    };
    const thumb = () => {
      const img = h('img', { src: picture(), alt: e.name, onerror: fallback });
      stage.classList.add('photo'); stage.replaceChildren(img);
    };
    if (e.broken || (e.isDir && !e.pkg)) fallback();
    else if (kind === 'image') {
      stage.classList.add('photo');
      const img = h('img', { src: WEB_IMAGES.has(e.ext) ? url : fileURL('image', e.path, `?v=${e.mtime}`), alt: e.name, title: 'Double-click to open', ondblclick: () => this.app.openEntries([e]), onerror: () => thumb() });
      stage.append(img);
    } else if (kind === 'video') stage.append((this.media = player(e, { fail: () => current() && thumb() })).el);
    else if (kind === 'audio') stage.append(h('div', { class: 'pane-empty' }, h('img', { src: iconFor(e, 96, this.app.knownByPath), alt: '', style: { width: '96px', display: 'block', margin: '0 auto 16px' } }), (this.media = player(e, { fail: () => current() && fallback() })).el));
    else if (kind === 'pdf') stage.append(h('iframe', { src: `${url}#toolbar=0&navpanes=0&view=FitH`, title: e.name }));
    else if (TEXT.has(kind) || (kind === 'file' && e.size < 2e6)) {
      api.readText(e.path).then((r) => {
        if (!current()) return;
        if (r.binary) { if (kind === 'file' && !this.app.isMac) fallback(); else thumb(); return; }
        stage.append(h('pre', { tabindex: '0' }, r.text || '(empty file)', r.truncated ? '\n\n… Only the beginning is shown.' : ''));
      }, fallback);
    } else thumb();
    this.el.replaceChildren(stage, h('div', { class: 'pane-info' }, h('h3', {}, e.name), h('small', { style: { color: 'var(--dim)' } }, [typeName(e), e.isDir ? null : fmtSize(e.size)].filter(Boolean).join(' · ')),
      isMedia(e) && this.app.settings.photoViewer ? h('p', {}, h('button', { class: 'btn', onclick: () => { this.media?.el.pause(); this.app.openEntries([e]); } }, 'Open in a large window')) : null));
  }

  async details(sel, current) {
    const { app } = this, e = sel.length === 1 ? sel[0] : null;
    if (!e) {
      const total = sel.reduce((n, x) => n + (x.isDir ? app.sizes.get(x.path) || 0 : x.size || 0), 0);
      this.el.replaceChildren(h('div', { class: 'pane-details' }, h('img', { src: app.iconOf(app.tab.loc), alt: '', style: { width: '80px' } }), h('div', { class: 'pane-info', style: { border: 0, padding: 0 } }, h('h3', {}, sel.length ? `${fmtCount(sel.length)} selected` : app.title(app.tab.loc)),
        h('dl', { class: 'facts' }, sel.length ? [h('dt', {}, 'Size'), h('dd', {}, fmtSize(total))] : app.page ? null : [h('dt', {}, 'Contains'), h('dd', {}, fmtCount(app.tab.items.length))]))));
      return;
    }
    const kind = kindOf(e), picture = !e.broken && !e.isDir && ['image', 'video', 'pdf'].includes(kind);
    const img = h('img', { src: picture ? fileURL('thumb', e.path, `?s=512&v=${e.mtime}`) : iconFor(e, 96, app.knownByPath), alt: '', style: picture ? {} : { width: '96px' }, onerror: () => { img.onerror = null; img.src = iconFor(e, 96, app.knownByPath); img.style.width = '96px'; } });
    const facts = h('dl', { class: 'facts' });
    const add = (label, value) => { if (value) facts.append(h('dt', {}, label), h('dd', {}, value)); };
    add('Type', typeName(e));
    const size = e.isDir ? app.sizes.get(e.path) : e.size;
    add('Size', size === undefined || size === null ? '' : fmtSize(size));
    add('Location', app.pretty(dirname(e.origin || e.path)));
    add('Modified', fmtLongDate(e.mtime)); add('Created', fmtLongDate(e.btime));
    this.el.replaceChildren(h('div', { class: 'pane-details' }, img, h('div', { class: 'pane-info', style: { border: 0, padding: 0, maxHeight: 'none' } }, h('h3', {}, e.name), facts, h('p', {}, h('button', { class: 'btn', onclick: () => app.run('properties') }, 'Properties')))));
    if (kind === 'image' && WEB_IMAGES.has(e.ext)) {
      const full = new Image();
      full.onload = () => { if (current()) add('Dimensions', `${full.naturalWidth} × ${full.naturalHeight}`); };
      full.src = fileURL('file', e.path, `?v=${e.mtime}`);
    }
    const more = await api.details(e.path).catch(() => null);
    if (more?.target && current()) add('Link to', more.target);
  }
}
