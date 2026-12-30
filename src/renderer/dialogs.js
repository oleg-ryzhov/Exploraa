// Properties, settings, renaming many files, and the list of shortcuts.
import { api, dirname, fileURL, h, icon } from './dom.js';
import { fmtBytes, fmtCount, fmtLongDate, fmtSize } from './format.js';
import { buttons, modal, toast } from './popup.js';
import { iconFor } from './file-icons.js';
import { kindOf, splitName, typeName } from '../shared/types.js';

/* ---------- properties ---------- */

export async function properties(app, entries) {
  const one = entries.length === 1 ? entries[0] : null, inTrash = app.tab.loc === 'trash:', task = {};
  const info = one ? await api.details(one.path).catch(() => null) : null;
  const root = one && (app.drives.some((d) => d.path === one.path) || one.path === app.folders.home);
  const size = h('dd', {}, 'Calculating…'), contains = h('dd', {}, '…'), folders = entries.some((e) => e.isDir);
  const name = one ? h('input', { class: 'input', type: 'text', value: one.name, spellcheck: 'false', readonly: inTrash || root || one.broken, 'aria-label': 'Name' }) : h('b', {}, fmtCount(entries.length));
  const readOnly = one && info && !one.isDir && !inTrash ? h('input', { type: 'checkbox', checked: !(info.mode & 0o200), disabled: !info.mine }) : null;
  const same = (fn) => { const all = new Set(entries.map(fn)); return all.size === 1 ? [...all][0] : null; };
  const fact = (label, value) => (value ? [h('dt', {}, label), value instanceof Node ? value : h('dd', {}, value)] : null);
  const kind = one && kindOf(one), error = h('p', { class: 'error-text' });

  if (folders) {
    app.taskFor(task, await api.measure(entries.map((e) => e.path)), (d) => {
      if (d.error) { size.textContent = 'Couldn’t be measured'; contains.textContent = ''; return; }
      if (!d.total) return;
      size.textContent = `${fmtSize(d.total.size)} (${fmtBytes(d.total.size)})${d.done ? '' : ' …'}`;
      contains.textContent = `${fmtCount(d.total.files, 'file')}${d.total.folders === undefined ? '' : `, ${fmtCount(d.total.folders, 'folder')}`}`;
    });
  } else { const n = entries.reduce((a, e) => a + (e.size || 0), 0); size.textContent = `${fmtSize(n)} (${fmtBytes(n)})`; }

  await modal((close) => {
    const save = async (e) => {
      e?.preventDefault();
      try {
        if (readOnly && readOnly.checked !== !(info.mode & 0o200)) await api.setReadOnly(one.path, readOnly.checked);
        if (one && !name.readOnly && name.value.trim() && name.value !== one.name) { const to = await api.rename(one.path, name.value.trim()); if (app.tab.loc === dirname(to) && !app.tab.search) app.refresh({ select: [to] }); else app.refresh(); }
        close();
      } catch (err) { error.textContent = err.message; }
    };
    const img = h('img', { alt: '', src: one ? (kind === 'image' ? fileURL('thumb', one.path, `?s=96&v=${one.mtime}`) : iconFor(one, 48, app.knownByPath)) : app.iconOf('mac:'), onerror: () => { img.onerror = null; img.src = iconFor(one, 48, app.knownByPath); } });
    return h('form', { onsubmit: save, style: { display: 'contents' } },
      h('div', { class: 'dialog-body' }, h('div', { class: 'prop-head' }, img, name),
        h('dl', { class: 'facts' },
          fact('Type', one ? typeName(one) : same(typeName) || 'Multiple types'), fact('Location', app.pretty(same((e) => dirname(e.origin || e.path)) || 'Various folders')),
          info?.target ? fact('Link to', info.target) : null, fact('Size', size), folders ? fact('Contains', contains) : null,
          one ? [fact('Created', fmtLongDate(one.btime)), fact('Modified', fmtLongDate(one.mtime)), info ? fact('Opened', fmtLongDate(info.atime)) : null, one.deleted ? fact('Deleted', fmtLongDate(one.deleted)) : null] : null,
          info ? fact('Access', info.writable ? 'You can read and change it' : 'You can only read it') : null,
          readOnly ? [h('dt', {}, 'Attributes'), h('dd', {}, h('label', { style: { display: 'flex', gap: '8px' } }, readOnly, 'Read-only'))] : null),
        error),
      buttons(close, [{ label: 'OK', primary: true, submit: true }, { label: 'Cancel', value: null }]));
  }, { title: 'Properties', width: 480 });
  if (task.task) api.cancelTask(task.task);
}

/* ---------- renaming several files ---------- */

export async function bulkRename(app, entries) {
  let mode = 'number', names = [];
  const list = h('div', { class: 'rename-table' }), error = h('p', { class: 'error-text' });
  const text = (value, label) => h('input', { class: 'input', type: 'text', spellcheck: 'false', value, 'aria-label': label, oninput: () => draw() });
  const base = text(splitName(entries[0].name, entries[0].isDir)[0], 'New name'), start = h('input', { class: 'input', type: 'number', value: '1', min: '0', 'aria-label': 'Start at', oninput: () => draw() });
  const find = text('', 'Find'), put = text('', 'Replace with');
  const numbered = h('div', { class: 'form-grid' }, h('label', {}, 'New name'), base, h('label', {}, 'Start at'), start);
  const replacing = h('div', { class: 'form-grid', hidden: true }, h('label', {}, 'Find'), find, h('label', {}, 'Replace with'), put);
  const tab = (id, label) => h('button', { class: 'btn', type: 'button', 'aria-pressed': id === mode, onclick: () => { mode = id; numbered.hidden = id !== 'number'; replacing.hidden = id !== 'replace'; for (const b of tabs.children) b.setAttribute('aria-pressed', b === tabs.children[id === 'number' ? 0 : 1]); (id === 'number' ? base : find).focus(); draw(); } }, label);
  const tabs = h('div', { style: { display: 'flex', gap: '8px', marginBottom: '14px' } }, tab('number', 'Name and number'), tab('replace', 'Find and replace'));
  let ok;
  const draw = () => {
    const digits = String((+start.value || 0) + entries.length - 1).length;
    names = entries.map((e, i) => {
      const [stem, ext] = splitName(e.name, e.isDir);
      if (mode === 'replace') return find.value ? stem.split(find.value).join(put.value) + ext : e.name;
      return `${base.value.trim()} (${String((+start.value || 0) + i).padStart(digits, '0')})${ext}`;
    });
    const seen = new Map();
    entries.forEach((e, i) => { const k = `${dirname(e.path)}/${names[i].toLowerCase()}`; seen.set(k, (seen.get(k) || 0) + 1); });
    const bad = (i) => !splitName(names[i], false)[0].trim() || names[i].includes('/') || seen.get(`${dirname(entries[i].path)}/${names[i].toLowerCase()}`) > 1 || (mode === 'number' && !base.value.trim());
    const problems = entries.filter((_, i) => bad(i)).length;
    list.replaceChildren(...entries.slice(0, 200).map((e, i) => h('div', { class: bad(i) ? 'bad' : '' }, h('span', { title: e.name }, e.name), icon('arrow_right', 12), h('span', { title: names[i] }, names[i]))));
    error.textContent = problems ? 'Some names are empty, contain “/” or are used twice.' : '';
    if (ok) ok.disabled = !!problems || names.every((n, i) => n === entries[i].name);
  };
  const done = await modal((close) => {
    const foot = buttons(close, [{ label: 'Rename', primary: true, submit: true }, { label: 'Cancel', value: null }]);
    ok = foot.querySelector('button');
    base.autofocus = true;
    draw();
    return h('form', {
      style: { display: 'contents' }, onsubmit: async (e) => {
        e.preventDefault();
        try { close(await api.renameMany(entries.map((x, i) => ({ path: x.path, name: names[i] })))); } catch (err) { error.textContent = err.message; }
      },
    }, h('div', { class: 'dialog-body' }, tabs, numbered, replacing, list, error), foot);
  }, { title: `Rename ${fmtCount(entries.length)}`, width: 600 });
  if (done) { app.refresh({ select: done }); toast(`Renamed ${fmtCount(done.length)}`, { label: 'Undo', run: () => app.run('undo') }); }
}

/* ---------- settings ---------- */

export function settingsDialog(app) {
  const s = app.settings;
  const row = (label, note, control) => h('label', { class: 'setting' }, h('span', {}, label, note ? h('small', {}, note) : null), control);
  const flip = (key, label, note, after) => row(label, note, h('input', { type: 'checkbox', class: 'switch', checked: !!s[key], onchange: async (e) => { const box = e.target, r = await app.set({ [key]: box.checked }); after?.(r, box); } }));
  const pick = (key, label, note, options) => row(label, note, h('select', { class: 'input', style: { width: 'auto' }, onchange: (e) => app.set({ [key]: e.target.value }) }, options.map(([v, t]) => h('option', { value: v, selected: s[key] === v }, t))));
  const places = [['home:', 'Home'], ['mac:', 'This Mac'], ['gallery:', 'Gallery'], [app.folders.home, 'Home folder'], [app.folders.desktop, 'Desktop'], [app.folders.documents, 'Documents'], [app.folders.downloads, 'Downloads']].filter(([p]) => p);
  if (!places.some(([p]) => p === s.startPage)) places.push([s.startPage, app.pretty(s.startPage)]);
  const gallery = h('div');
  const drawGallery = () => gallery.replaceChildren(...(s.galleryFolders || []).map((p) => h('div', { class: 'setting' }, h('span', {}, app.pretty(p)), h('button', { class: 'btn', type: 'button', onclick: async () => { await app.set({ galleryFolders: s.galleryFolders.filter((x) => x !== p) }); drawGallery(); } }, 'Remove'))),
    h('p', {}, h('button', { class: 'btn', type: 'button', onclick: async () => { const p = await api.chooseFolder(); if (p && !s.galleryFolders.includes(p)) { await app.set({ galleryFolders: [...(s.galleryFolders || []), p] }); drawGallery(); } } }, 'Add folder…')));
  drawGallery();
  return modal((close) => [
    h('div', { class: 'dialog-body' },
      h('h4', {}, 'Appearance'),
      pick('theme', 'Theme', null, [['system', 'Same as the system'], ['light', 'Light'], ['dark', 'Dark']]),
      app.isMac && pick('windowButtons', 'Window buttons', 'Where to close, minimize and zoom', [['windows', 'Right, as in Windows'], ['mac', 'Left, as on a Mac']]),
      flip('compact', 'Compact view', 'Less space between items'),
      h('h4', {}, 'Opening'),
      pick('startPage', 'New tabs open', null, places), flip('restoreTabs', 'Reopen tabs from last time'), flip('singleClick', 'Open items with a single click'),
      flip('photoViewer', 'Open photos, videos and music in Exploraá', 'Move through the whole folder with the arrow keys'),
      flip('globalShortcut', 'Open a window from any app', 'Ctrl+Alt+E', (ok, box) => { if (!ok) { box.checked = false; app.set({ globalShortcut: false }); toast('Another app already uses Ctrl+Alt+E.'); } }),
      app.isMac && flip('replaceFinder', 'Use Exploraá instead of Finder', `${app.foldersToo ? 'Folders and “Show in Finder”' : '“Show in Finder”'} in other apps open${app.foldersToo ? '' : 's'} here, and Exploraá starts with the Mac`, (ok, box) => { if (!ok) { s.replaceFinder = box.checked = !box.checked; toast('This works once Exploraá is in the Applications folder.'); } }),
      h('h4', {}, 'Files and folders'),
      flip('showHidden', 'Show hidden items'), flip('showExtensions', 'Show file name extensions'), flip('foldersFirst', 'Keep folders above files'), flip('folderSizes', 'Show folder sizes', 'Measured in the background'),
      flip('showCheckboxes', 'Item check boxes'), flip('confirmTrash', 'Ask before moving items to the Trash'),
      h('h4', {}, 'Keyboard and mouse'),
      pick('backspace', 'Backspace key', null, [['back', 'Goes back'], ['trash', 'Moves to the Trash']]),
      app.isMac && pick('ctrlClick', 'Ctrl and click', 'Command and click always selects more than one item', [['select', 'Selects, as in Windows'], ['menu', 'Opens the menu, as on a Mac']]),
      h('h4', {}, 'Gallery folders'), gallery,
      app.isMac && [h('h4', {}, 'Permissions'), h('div', { class: 'setting' }, h('span', {}, 'Full Disk Access', h('small', {}, 'Needed to see the Trash and some protected folders')), h('button', { class: 'btn', type: 'button', onclick: () => api.privacySettings() }, 'Open System Settings'))],
      h('p', { class: 'note' }, `Exploraá ${app.version}`)),
    buttons(close, [{ label: 'Done', primary: true, focus: true }]),
  ], { title: 'Settings', width: 560 });
}

/* ---------- shortcuts ---------- */

const KEYS = [
  ['Files', [['Open', 'Enter'], ['Open folder in a new tab', 'Ctrl+Enter'], ['Copy, cut, paste', 'Ctrl+C / X / V'], ['Undo, redo', 'Ctrl+Z / Y'], ['Rename', 'F2'], ['Next file while renaming', 'Tab'], ['New folder', 'Ctrl+Shift+N'], ['Move to Trash', 'Delete or Ctrl+D'], ['Delete permanently', 'Shift+Delete'], ['Properties', 'Alt+Enter'], ['Copy as path', 'Ctrl+Shift+C']]],
  ['Selecting', [['Select all', 'Ctrl+A'], ['Extend the selection', 'Shift+arrows'], ['Move without selecting', 'Ctrl+arrows'], ['Add or remove one item', 'Ctrl+Space'], ['Jump to a name', 'Type it'], ['Clear the selection', 'Esc'], ['Open the menu', 'Shift+F10']]],
  ['Getting around', [['Back, forward', 'Alt+← / →'], ['Up one folder', 'Alt+↑'], ['Address bar', 'Ctrl+L, Alt+D or F4'], ['Search', 'Ctrl+F, Ctrl+E or F3'], ['Refresh', 'F5'], ['Next part of the window', 'F6']]],
  ['Tabs and windows', [['New tab, close tab', 'Ctrl+T / W'], ['Reopen a closed tab', 'Ctrl+Shift+T'], ['Next, previous tab', 'Ctrl+Tab / Ctrl+Shift+Tab'], ['Go to a tab', 'Ctrl+1 to 9'], ['New window', 'Ctrl+N'], ['Full screen', 'F11']]],
  ['View', [['Icon sizes and layouts', 'Ctrl+Shift+1 to 8'], ['Bigger or smaller icons', 'Ctrl+scroll'], ['Quick Look or preview', 'Space'], ['Preview pane', 'Alt+P'], ['Details pane', 'Alt+Shift+P'], ['Hidden items', 'Ctrl+Shift+.'], ['Settings', 'Ctrl+,']]],
  ['Pictures, videos and music', [['Next, previous file', '→ / ←'], ['Play or pause', 'Space'], ['Back, forward 10 seconds', 'Shift+← / →'], ['Zoom, fit', '+ / − / 0'], ['Rotate', 'R'], ['Full screen', 'F11 or F'], ['Slide show', 'F5'], ['Close', 'Esc']]],
];
export const shortcutsDialog = (app) => modal((close) => [
  h('div', { class: 'dialog-body' }, app.isMac && h('p', { class: 'note' }, 'Command works in place of Ctrl, except with Tab and Space, which macOS keeps for itself.'), h('div', { class: 'keys-grid' }, KEYS.map(([title, list]) => h('section', {}, h('h4', {}, title), list.map(([what, keys]) => h('div', {}, h('span', {}, what), h('kbd', {}, keys))))))),
  buttons(close, [{ label: 'Close', primary: true, focus: true }]),
], { title: 'Keyboard shortcuts', width: 720 });
