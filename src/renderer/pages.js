// The Home and This Mac pages.
import { api, dirname, h, icon } from './dom.js';
import { fmtDate, fmtSize } from './format.js';
import { showMenu } from './popup.js';
import { iconFor } from './file-icons.js';
import { isMedia } from '../shared/types.js';
import * as dnd from './dnd.js';

function card(app, loc, detail, extra) {
  const el = h('button', {
    class: 'card', title: app.pretty(loc), onclick: (e) => (e.ctrlKey || e.metaKey ? app.openTab(loc, { background: true }) : app.go(loc)), onauxclick: (e) => { if (e.button === 1) app.openTab(loc, { background: true }); },
    oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); app.sidebar.menu(loc, e.clientX, e.clientY); },
  }, h('img', { src: app.iconOf(loc), alt: '', draggable: false }), h('div', {}, h('b', {}, app.title(loc)), extra, h('small', {}, detail)));
  dnd.target(el, () => loc, app);
  return el;
}

/** A card with advice. Closing it is remembered. */
function tip(app, key, title, text, buttons) {
  return h('section', { class: 'tip' }, h('div', {}, h('b', {}, title), text, buttons ? h('p', {}, buttons) : null),
    h('button', { class: 'twist', 'aria-label': 'Close', title: 'Close', onclick: () => app.set({ [key]: false }) }, icon('dismiss', 12)));
}
const button = (label, run) => h('button', { class: 'btn', onclick: run }, label);
const started = (app) => tip(app, 'tips', 'Getting started', h('ul', {},
  h('li', {}, h('b', {}, 'Click a file'), ' to see it in the pane on the right. Drag the edge of the pane to make it bigger.'),
  h('li', {}, h('b', {}, 'Double-click a picture, video or song'), ' to open it in a window of its own. The arrow keys ← → go to the next file.'),
  h('li', {}, h('b', {}, 'Use the shortcuts you know'), ' from Windows, such as Ctrl+C, Ctrl+V and F2. Press F1 to see them all.'),
  app.replaces && h('li', {}, h('b', {}, 'Exploraá takes over from Finder'), app.foldersToo ? ': folders open here from other apps too, ' : ': “Show in Finder” in other apps leads here, ', 'and it starts with the Mac. You can change this in Settings.')),
[button('Got it', () => app.set({ tips: false })), ' ', button('User guide', () => app.run('guide'))]);
const trashHidden = (app) => tip(app, 'trashTip', 'One permission is missing', h('p', {}, 'macOS hides the Trash from Exploraá, so the Trash page stays empty and Ctrl+Z may not bring back a deleted file. Turn on Exploraá under Full Disk Access, then open the app again.'),
  [button('Open System Settings', () => api.privacySettings())]);

// What the last look found, so that the page has its full height at once and nothing moves when it is drawn again.
let denied = false;
const known = new Map();

export function homePage(app) {
  const recent = h('div'), tips = h('div', { class: 'tips' }, app.settings.tips ? started(app) : null);
  if (app.settings.trashTip) {
    const advice = trashHidden(app);
    if (denied) tips.prepend(advice);
    api.trashDenied().then((yes) => { denied = yes; if (yes) tips.prepend(advice); else advice.remove(); }, () => {});
  }
  const el = h('div', { class: 'page', tabindex: '-1' }, tips,
    h('h3', {}, 'Quick access'), h('div', { class: 'cards' }, (app.settings.pinned || []).map((p) => card(app, p, app.pretty(dirname(p))))),
    h('h3', {}, 'Recent'), recent);
  const { recents } = app.settings;
  const none = () => recent.replaceChildren(h('p', { class: 'note' }, 'Files you open in Exploraá show up here.'));
  const at = new Map(recents.slice(0, 30).map((r) => [r.path, r.at])), paths = [...at.keys()];
  const fill = (found) => (found.length ? recent.replaceChildren(...found.map((e) => row(app, e, at.get(e.path)))) : none());
  const before = paths.map((p) => known.get(p)).filter(Boolean);
  if (before.length || !paths.length) fill(before);
  if (paths.length) api.describeAll(paths).then((found) => { known.clear(); for (const e of found) known.set(e.path, e); fill(found); }, none);
  return el;
}

function row(app, e, at) {
  const location = () => app.go(dirname(e.path), { select: [e.path] });
  const open = () => {
    if (isMedia(e) && app.settings.photoViewer) openMedia(app, e); else app.attempt('This file couldn’t be opened', () => api.open([e.path]));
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

/** A photo, video or song opened from Recent still gets its whole folder behind it. */
async function openMedia(app, e) {
  const all = await api.list(dirname(e.path), { hidden: false }).catch(() => [e]);
  const list = (Array.isArray(all) ? all : all.entries).filter(isMedia).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const i = list.findIndex((x) => x.path === e.path);
  api.viewer((i < 0 ? [e] : list).map(({ path, name, ext, mtime, size }) => ({ path, name, ext, mtime, size })), Math.max(0, i));
}

export function macPage(app) {
  const { home, icloud, desktop, documents, downloads, pictures, music, videos, applications } = app.folders;
  const folders = [desktop, documents, downloads, pictures, music, videos, applications, icloud, home].filter(Boolean);
  return h('div', { class: 'page', tabindex: '-1' },
    h('h3', {}, 'Folders'), h('div', { class: 'cards' }, folders.map((p) => card(app, p, app.pretty(dirname(p))))),
    h('h3', {}, 'Devices and drives'), h('div', { class: 'cards drives' }, app.drives.map((d) => {
      const used = d.total ? 1 - d.free / d.total : 0;
      return card(app, d.path, d.total ? `${fmtSize(d.free)} free of ${fmtSize(d.total)}` : '', d.total ? h('div', { class: `usage${used > 0.9 ? ' full' : ''}` }, h('i', { style: { width: `${Math.round(used * 100)}%` } })) : null);
    })));
}
