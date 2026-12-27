// The Home and This Mac pages.
import { api, dirname, h } from './dom.js';
import { fmtDate, fmtSize } from './format.js';
import { showMenu } from './popup.js';
import { iconFor } from './file-icons.js';
import { kindOf } from '../shared/types.js';
import * as dnd from './dnd.js';

function card(app, loc, detail, extra) {
  const el = h('button', {
    class: 'card', title: app.pretty(loc), onclick: (e) => (e.ctrlKey || e.metaKey ? app.openTab(loc, { background: true }) : app.go(loc)), onauxclick: (e) => { if (e.button === 1) app.openTab(loc, { background: true }); },
    oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); app.sidebar.menu(loc, e.clientX, e.clientY); },
  }, h('img', { src: app.iconOf(loc), alt: '', draggable: false }), h('div', {}, h('b', {}, app.title(loc)), extra, h('small', {}, detail)));
  dnd.target(el, () => loc, app);
  return el;
}

export function homePage(app) {
  const recent = h('div');
  const el = h('div', { class: 'page', tabindex: '-1' },
    h('h3', {}, 'Quick access'), h('div', { class: 'cards' }, (app.settings.pinned || []).map((p) => card(app, p, app.pretty(dirname(p))))),
    h('h3', {}, 'Recent'), recent);
  const { recents } = app.settings;
  const none = () => recent.replaceChildren(h('p', { class: 'note' }, 'Files you open in Exploraá show up here.'));
  if (!recents.length) none();
  else api.describeAll(recents.slice(0, 30).map((r) => r.path)).then((found) => {
    if (!found.length) return none();
    const at = new Map(recents.map((r) => [r.path, r.at]));
    recent.replaceChildren(...found.map((e) => row(app, e, at.get(e.path))));
  }, none);
  return el;
}

function row(app, e, at) {
  const location = () => app.go(dirname(e.path), { select: [e.path] });
  const open = () => {
    if (kindOf(e) === 'image' && app.settings.photoViewer) openPhoto(app, e); else app.attempt('This file couldn’t be opened', () => api.open([e.path]));
  };
  return h('button', {
    class: 'recent', title: app.pretty(e.path), onclick: () => (e.isDir ? app.go(e.path) : open()),
    oncontextmenu: (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      showMenu([
        { label: 'Open', icon: 'open', run: open }, { label: 'Open file location', icon: 'folder_open', run: location }, { label: 'Copy as path', icon: 'link', run: () => api.copyText(e.path) }, '-',
        { label: 'Remove from Recent', icon: 'dismiss', run: () => app.set({ recents: app.settings.recents.filter((r) => r.path !== e.path) }) }, { label: 'Clear Recent', run: () => app.set({ recents: [] }) },
      ], { x: ev.clientX, y: ev.clientY });
    },
  }, h('span', {}, h('img', { src: iconFor(e, 16, app.knownByPath), alt: '' }), h('span', { style: { color: 'inherit' } }, e.name)), h('span', {}, app.pretty(dirname(e.path))), h('span', {}, fmtDate(at)));
}

/** A photo opened from Recent still gets its whole folder behind it. */
async function openPhoto(app, e) {
  const all = await api.list(dirname(e.path), { hidden: false }).catch(() => [e]);
  const list = (Array.isArray(all) ? all : all.entries).filter((x) => kindOf(x) === 'image' && !x.broken).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const i = list.findIndex((x) => x.path === e.path);
  api.viewer((i < 0 ? [e] : list).map(({ path, name, ext, mtime, size }) => ({ path, name, ext, mtime, size })), Math.max(0, i));
}

export function macPage(app) {
  const { home, icloud, desktop, documents, downloads, pictures, music, videos, applications } = app.folders;
  const folders = [desktop, documents, downloads, pictures, music, videos, applications, icloud, home].filter(Boolean);
  return h('div', { class: 'page', tabindex: '-1' },
    h('h3', {}, 'Folders'), h('div', { class: 'cards' }, folders.map((p) => card(app, p, app.pretty(dirname(p))))),
    h('h3', {}, 'Devices and drives'), h('div', { class: 'cards' }, app.drives.map((d) => {
      const used = d.total ? 1 - d.free / d.total : 0;
      return card(app, d.path, d.total ? `${fmtSize(d.free)} free of ${fmtSize(d.total)}` : '', d.total ? h('div', { class: `usage${used > 0.9 ? ' full' : ''}` }, h('i', { style: { width: `${Math.round(used * 100)}%` } })) : null);
    })));
}
