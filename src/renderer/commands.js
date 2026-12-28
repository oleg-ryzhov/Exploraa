// Every command the app has, the command bar, and the right-click menus.
import { api, basename, dirname, h, icon, isPath } from './dom.js';
import { buttons, closeMenus, menuOpen, modal, showMenu, toast } from './popup.js';
import { COLUMNS, MODES } from './file-view.js';
import { isMedia, kindOf } from '../shared/types.js';
import { typing } from './keys.js';
import { properties, settingsDialog, shortcutsDialog } from './dialogs.js';

const EDITING = { cut: 'cut', copy: 'copy', paste: 'paste', selectAll: 'selectAll', undo: 'undo', redo: 'redo' };
const FILE_COMMANDS = new Set(['trash', 'remove', 'open', 'openTab', 'rename', 'compress', 'invertSelection', 'properties', 'newFolder']);
const SORTS = [['name', 'Name'], ['mtime', 'Date modified'], ['type', 'Type'], ['size', 'Size'], ['btime', 'Date created']];
const GROUPS = [['none', '(None)'], ['name', 'Name'], ['mtime', 'Date modified'], ['month', 'Month'], ['type', 'Type'], ['size', 'Size']];

export class Commands {
  constructor(app) {
    this.app = app;
    const b = (id, name, label, key, props = {}) => h('button', {
      class: `tool${props.wide ? ' wide' : ''}${props.text ? ' text' : ''}`, title: key ? `${label} (${key})` : label, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: () => this.run(id),
    }, icon(name), props.text ? h('span', {}, label) : null);
    const drop = (name, label, items, props = {}) => {
      const el = h('button', {
        class: `tool${props.wide ? ' wide' : ''}${props.text ? ' text' : ''}`, title: label, 'aria-label': label, 'aria-haspopup': 'menu', onmousedown: (e) => e.preventDefault(),
        onclick: () => (el.hasAttribute('aria-expanded') && menuOpen() ? closeMenus() : showMenu(items(), { anchor: el, align: props.align })),
      }, icon(name), props.text ? h('span', {}, label) : null, props.text ? icon('chevron_down', 12) : null);
      return el;
    };
    const sep = (wide) => h('div', { class: `bar-sep${wide ? ' wide' : ''}` });
    this.buttons = {
      cut: b('cut', 'cut', 'Cut', 'Ctrl+X'), copy: b('copy', 'copy', 'Copy', 'Ctrl+C'), paste: b('paste', 'clipboard_paste', 'Paste', 'Ctrl+V'),
      rename: b('rename', 'rename', 'Rename', 'F2'), share: b('share', 'share', 'Share'), trash: b('trash', 'delete', 'Delete', 'Delete'),
      previewPane: b('previewPane', 'panel_right', 'Preview', 'Alt+P', { text: true }), detailsPane: b('detailsPane', 'info', 'Details', 'Alt+Shift+P', { text: true, wide: true }),
    };
    this.newButton = drop('add', 'New', () => this.newItems(), { text: true });
    this.sortButton = drop('arrow_sort', 'Sort', () => this.sortItems(), { text: true });
    this.viewButton = drop('grid', 'View', () => this.viewItems(), { text: true });
    this.trashButtons = [
      h('button', { class: 'tool', onclick: () => this.run('emptyTrash') }, icon('delete'), 'Empty Trash'),
      h('button', { class: 'tool', onclick: () => this.run('restore') }, icon('arrow_reset'), h('span', {}, 'Restore')),
    ];
    const { cut, copy, paste, rename, share, trash, previewPane, detailsPane } = this.buttons;
    this.normal = [this.newButton, sep(), cut, copy, paste, rename, share, trash, sep()];
    document.getElementById('commandbar').append(
      ...this.normal, ...this.trashButtons, this.trashSep = sep(), this.sortButton, this.viewButton, sep(),
      drop('more_horizontal', 'See more', () => this.moreItems()), h('div', { class: 'bar-gap' }), previewPane, detailsPane,
    );
    this.update();
  }

  update() {
    const { app } = this;
    if (!app.tab) return;
    const sel = app.selection(), inTrash = app.tab.loc === 'trash:', any = sel.length > 0;
    for (const el of this.normal) el.hidden = inTrash;
    for (const el of [...this.trashButtons, this.trashSep]) el.hidden = !inTrash;
    this.trashButtons[1].disabled = !any;
    const { cut, copy, paste, rename, share, trash, previewPane, detailsPane } = this.buttons;
    this.newButton.disabled = !app.folder;
    for (const el of [cut, copy, rename, trash]) el.disabled = !any;
    share.disabled = !any || !app.isMac;
    paste.disabled = !app.folder || (!app.clip.set.size && !app.isMac);
    this.sortButton.disabled = this.viewButton.disabled = !!app.page;
    previewPane.setAttribute('aria-pressed', app.settings.sidePane === 'preview');
    detailsPane.setAttribute('aria-pressed', app.settings.sidePane === 'details');
  }

  /* ---------- menus ---------- */

  item(label, id, extra = {}) { return { label, run: () => this.run(id), ...extra }; }
  toggle(label, key, extra) { return { label, checked: !!this.app.settings[key], run: () => this.app.set({ [key]: !this.app.settings[key] }), ...extra }; }

  newItems() {
    return [
      this.item('Folder', 'newFolder', { icon: 'folder_add', key: 'Ctrl+Shift+N' }), '-',
      this.item('Text Document', 'newText', { icon: 'document_text' }), this.item('Markdown Document', 'newMarkdown', { icon: 'document_text' }), this.item('Empty File', 'newFile', { icon: 'document_add' }),
    ];
  }
  sortItems() {
    const { app } = this, { sort, desc, group } = app.tab.view;
    const extra = app.tab.loc === 'trash:' ? [['origin', 'Original location'], ['deleted', 'Date deleted']] : app.tab.search ? [['folder', 'Folder']] : [];
    return [
      ...[...SORTS, ...extra].map(([id, label]) => ({ label, checked: sort === id, run: () => app.sortBy(id) })), '-',
      { label: 'Ascending', checked: !desc, run: () => app.sortBy(sort, false) }, { label: 'Descending', checked: desc, run: () => app.sortBy(sort, true) }, '-',
      this.toggle('Folders first', 'foldersFirst'),
      { label: 'Group by', icon: 'group', sub: this.groupItems(group) },
    ];
  }
  groupItems(group = this.app.tab.view.group) { return GROUPS.map(([id, label]) => ({ label, checked: group === id, run: () => this.app.setView({ group: id }) })); }
  viewItems() {
    const { app } = this;
    return [
      ...MODES.map(([id, label, img], i) => ({ label, icon: img, checked: app.tab.view.mode === id, key: `Ctrl+Shift+${i + 1}`, run: () => app.setView({ mode: id }) })), '-',
      { label: 'Use this view for all folders', run: () => this.run('viewEverywhere') }, '-',
      { label: 'Show', icon: 'eye', sub: [
        this.toggle('Navigation pane', 'showSidebar'),
        { label: 'Preview pane', key: 'Alt+P', checked: app.settings.sidePane === 'preview', run: () => this.run('previewPane') },
        { label: 'Details pane', key: 'Alt+Shift+P', checked: app.settings.sidePane === 'details', run: () => this.run('detailsPane') }, '-',
        this.toggle('File name extensions', 'showExtensions'), this.toggle('Hidden items', 'showHidden', { key: 'Ctrl+Shift+.' }), this.toggle('Item check boxes', 'showCheckboxes'),
        this.toggle('Folder sizes', 'folderSizes'), this.toggle('Compact view', 'compact'),
      ] },
    ];
  }
  moreItems() {
    const { app } = this, sel = app.selection(), { undo, redo } = app.history;
    const zip = sel.length === 1 && kindOf(sel[0]) === 'archive', inTrash = app.tab.loc === 'trash:';
    return [
      this.item(undo ? `Undo ${undo}` : 'Undo', 'undo', { icon: 'arrow_undo', key: 'Ctrl+Z', disabled: !undo }), this.item(redo ? `Redo ${redo}` : 'Redo', 'redo', { icon: 'arrow_redo', key: 'Ctrl+Y', disabled: !redo }), '-',
      !inTrash && this.item('Compress to ZIP file', 'compress', { icon: 'folder_zip', disabled: !sel.length }), zip && !inTrash && this.item('Extract all', 'extract', { icon: 'archive' }),
      this.item('Copy as path', 'copyPath', { icon: 'link', key: 'Ctrl+Shift+C', disabled: !sel.length && !isPath(app.tab.loc) }), '-',
      this.item('Select all', 'selectAll', { icon: 'select_all_on', key: 'Ctrl+A', disabled: !!app.page }), this.item('Select none', 'selectNone', { disabled: !sel.length }), this.item('Invert selection', 'invertSelection', { disabled: !!app.page }), '-',
      app.isMac && this.item('Open in Terminal', 'terminal', { icon: 'window_console', disabled: !app.folder }),
      this.item('Properties', 'properties', { icon: 'info', key: 'Alt+Enter', disabled: !sel.length && !isPath(app.tab.loc) }), '-',
      this.item('User guide', 'guide', { icon: 'document_text' }), this.item('Keyboard shortcuts', 'shortcuts', { icon: 'keyboard', key: 'F1' }), this.item('Settings', 'settings', { icon: 'settings', key: 'Ctrl+,' }),
    ];
  }

  openWithMenu(entry) {
    const { app } = this;
    return async () => {
      const apps = await api.appsFor(entry.path).catch(() => []);
      const use = (a) => app.attempt('Couldn’t open the file', () => api.openWith(a, [entry.path]));
      const items = apps.slice(0, 14).map((a, i) => ({ label: `${basename(a).replace(/\.app$/, '')}${i ? '' : ' (default)'}`, img: `exploraa://icon${a.split('/').map(encodeURIComponent).join('/')}`, run: () => use(a) }));
      if (items.length > 1) items.splice(1, 0, '-');
      return [...items, '-', { label: 'Choose another app…', run: async () => { const a = await api.chooseApp(); if (a) use(a); } }];
    };
  }

  contextMenu(x, y) {
    const { app } = this, sel = app.selection();
    if (app.page) return;
    showMenu(app.tab.loc === 'trash:' ? this.trashItems(sel) : sel.length ? this.fileItems(sel) : this.backgroundItems(), { x, y });
  }
  trashItems(sel) {
    return sel.length ? [
      this.item('Restore', 'restore', { icon: 'arrow_reset' }), this.item('Cut', 'cut', { icon: 'cut', key: 'Ctrl+X' }), '-',
      this.item('Delete permanently', 'remove', { icon: 'delete', key: 'Delete', danger: true }), '-', this.item('Properties', 'properties', { icon: 'info', key: 'Alt+Enter' }),
    ] : [this.item('Empty Trash', 'emptyTrash', { icon: 'delete' }), '-', { label: 'View', icon: 'grid', sub: this.viewItems() }, { label: 'Sort by', icon: 'arrow_sort', sub: this.sortItems() }, this.item('Refresh', 'refresh', { icon: 'arrow_clockwise', key: 'F5' })];
  }
  fileItems(sel) {
    const { app } = this, one = sel.length === 1 ? sel[0] : null, dirs = sel.every((e) => e.isDir), paths = sel.map((e) => e.path);
    const pinned = app.settings.pinned || [], elsewhere = app.tab.search || app.tab.loc === 'gallery:';
    return [
      { row: [
        { label: 'Cut', icon: 'cut', key: 'Ctrl+X', run: () => this.run('cut') }, { label: 'Copy', icon: 'copy', key: 'Ctrl+C', run: () => this.run('copy') },
        { label: 'Rename', icon: 'rename', key: 'F2', run: () => this.run('rename') }, { label: 'Share', icon: 'share', disabled: !app.isMac, run: () => this.run('share') },
        { label: 'Delete', icon: 'delete', key: 'Delete', run: () => this.run('trash') },
      ] },
      this.item('Open', 'open', { icon: dirs ? 'folder_open' : 'open', key: 'Enter' }),
      one?.isDir && app.clip.set.size && this.item('Paste into folder', 'pasteInto', { icon: 'clipboard_paste' }),
      dirs && this.item('Open in new tab', 'openTab', { icon: 'tab_add', key: 'Ctrl+Enter' }), dirs && this.item('Open in new window', 'openWindow', { icon: 'window_new' }),
      one && !one.isDir && app.isMac && { label: 'Open with', icon: 'apps', sub: this.openWithMenu(one) },
      one && isMedia(one) && app.settings.photoViewer && this.item('Open in default app', 'openDefault', { icon: 'apps' }),
      elsewhere && one && this.item('Open file location', 'location', { icon: 'folder_open' }), '-',
      dirs && { label: paths.every((p) => pinned.includes(p)) ? 'Unpin from sidebar' : 'Pin to sidebar', icon: paths.every((p) => pinned.includes(p)) ? 'pin_off' : 'pin', run: () => app.togglePin(paths) },
      one?.pkg && this.item('Show package contents', 'package', { icon: 'folder_open' }),
      this.item('Compress to ZIP file', 'compress', { icon: 'folder_zip' }), one && kindOf(one) === 'archive' && this.item('Extract all', 'extract', { icon: 'archive' }),
      this.item('Copy as path', 'copyPath', { icon: 'link', key: 'Ctrl+Shift+C' }), '-',
      app.isMac && this.item('Quick Look', 'quickLook', { icon: 'eye', key: 'Space' }), app.isMac && this.item('Show in Finder', 'reveal', { icon: 'desktop' }),
      one?.isDir && app.isMac && this.item('Open in Terminal', 'terminal', { icon: 'window_console' }), '-',
      this.item('Properties', 'properties', { icon: 'info', key: 'Alt+Enter' }),
    ];
  }
  backgroundItems() {
    const { app } = this, { undo } = app.history;
    return [
      { label: 'View', icon: 'grid', sub: this.viewItems() }, { label: 'Sort by', icon: 'arrow_sort', sub: this.sortItems() }, { label: 'Group by', icon: 'group', sub: this.groupItems() },
      this.item('Refresh', 'refresh', { icon: 'arrow_clockwise', key: 'F5' }), '-',
      this.item('Paste', 'paste', { icon: 'clipboard_paste', key: 'Ctrl+V', disabled: this.buttons.paste.disabled }), undo && this.item(`Undo ${undo}`, 'undo', { icon: 'arrow_undo', key: 'Ctrl+Z' }), '-',
      app.folder && { label: 'New', icon: 'add', sub: this.newItems() }, '-',
      app.isMac && app.folder && this.item('Open in Terminal', 'terminal', { icon: 'window_console' }), isPath(app.tab.loc) && this.item('Properties', 'properties', { icon: 'info', key: 'Alt+Enter' }),
    ];
  }
  columnMenu(x, y) {
    const { app } = this, fixed = app.tab.loc === 'trash:' || app.tab.search;
    const has = (id) => app.settings.columns.some((c) => c.id === id);
    const fit = (ids) => { for (const id of ids) app.resizeColumn(id, app.view.bestWidth(id)); app.saveColumns(); app.redraw(); };
    showMenu([
      { label: 'Size all columns to fit', run: () => fit(app.columnsFor(app.tab).map((c) => c.id)) }, '-',
      ...(fixed ? [] : ['name', 'mtime', 'type', 'size', 'btime'].map((id) => ({
        label: COLUMNS[id].label, checked: has(id), disabled: id === 'name',
        run: () => app.set({ columns: has(id) ? app.settings.columns.filter((c) => c.id !== id) : [...app.settings.columns, { id, width: COLUMNS[id].width }] }),
      }))),
    ], { x, y });
  }

  /* ---------- doing things ---------- */

  run(id, fromMenu = false) {
    const { app } = this;
    if (fromMenu) {
      const dialog = document.querySelector('dialog[open]');
      if (typing() && EDITING[id]) return api.editRole(EDITING[id]);
      if (dialog || (typing() && FILE_COMMANDS.has(id))) return undefined;
    }
    const [name, arg] = id.includes(':') ? [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)] : [id];
    const sel = app.selection(), paths = sel.map((e) => e.path), dirs = sel.filter((e) => e.isDir);
    const put = async (mode) => {
      if (!paths.length) return;
      if (app.tab.loc === 'trash:' && mode === 'copy') mode = 'cut';
      app.clip = { mode, set: new Set(paths) }; app.view.refreshMarks(); this.update();
      await app.attempt(`Couldn’t ${mode}`, () => api.setClipboard(mode, paths));
    };
    const pane = (which) => app.set({ sidePane: app.settings.sidePane === which ? '' : which });
    const make = async (work, title) => {
      const target = await app.attempt(title, work);
      if (target && app.tab.loc === dirname(target) && !app.tab.search) app.refresh({ select: [target] });
    };
    const actions = {
      guide: () => api.guide(),
      settings: () => settingsDialog(app), shortcuts: () => shortcutsDialog(app),
      newTab: () => app.openTab(undefined, { after: false }), reopenTab: () => app.reopenTab(), closeTab: () => app.closeTab(), nextTab: () => app.stepTab(1), previousTab: () => app.stepTab(-1),
      duplicateTab: () => app.openTab(app.tab.loc), newWindow: () => api.newWindow([app.tab?.loc || 'home:']), closeWindow: () => api.window('close'), fullscreen: () => api.window('fullscreen'),
      back: () => app.jump('back', 'forward'), forward: () => app.jump('forward', 'back'), up: () => app.up(), go: () => app.go(arg),
      address: () => app.navBar.edit(), search: () => app.navBar.focusSearch(),
      refresh: () => { app.sizes.clear(); app.stopSizing(); if (app.tab.search && !app.tab.search.local) app.startSearch(app.tab); else app.refresh(); app.sidebar.reload(); },
      view: () => { if (!app.page) app.setView({ mode: arg }); }, viewEverywhere: () => this.viewEverywhere(),
      previewPane: () => pane('preview'), detailsPane: () => pane('details'), toggleHidden: () => app.set({ showHidden: !app.settings.showHidden }),
      newFolder: () => app.create('New folder', true), newText: () => app.create('New Text Document.txt', false), newMarkdown: () => app.create('New Document.md', false), newFile: () => app.create('New File', false),
      open: () => app.openEntries(sel), openTab: () => (dirs.length === 1 ? app.openTab(dirs[0].path) : app.openTabs(dirs.map((d) => d.path))), openWindow: () => dirs.forEach((d) => api.newWindow([d.path])),
      openDefault: () => app.attempt('This file couldn’t be opened', () => api.open(paths)), package: () => app.go(paths[0]),
      location: () => app.go(dirname(paths[0]), { select: [paths[0]] }), rename: () => app.rename(),
      cut: () => put('cut'), copy: () => put('copy'), paste: () => app.paste(), pasteInto: () => app.paste(paths[0]),
      copyPath: async () => {
        const list = paths.length ? paths : isPath(app.tab.loc) ? [app.tab.loc] : [];
        if (list.length) { await api.copyText(list.join('\n')); toast(list.length === 1 ? 'Path copied' : `${list.length} paths copied`); }
      },
      selectAll: () => { if (!app.page) app.view.select(app.tab.items.map((e) => e.path), { focus: app.tab.focus || app.tab.items[0]?.path, reveal: false }); },
      selectNone: () => { if (!app.page) app.view.select([], { focus: app.tab.focus, reveal: false }); },
      invertSelection: () => { if (!app.page) app.view.select(app.tab.items.filter((e) => !app.tab.selected.has(e.path)).map((e) => e.path), { focus: app.tab.focus, reveal: false }); },
      trash: () => app.trash(paths), remove: () => app.remove(paths), emptyTrash: () => app.emptyTrash(), restore: () => (paths.length ? app.restore(paths) : null),
      undo: () => app.step('undo'), redo: () => app.step('redo'),
      compress: () => { if (paths.length && app.tab.loc !== 'trash:') make(() => api.compress(paths), 'Couldn’t compress'); },
      extract: () => { if (paths.length === 1 && app.tab.loc !== 'trash:') make(() => api.extract(paths[0]), 'Couldn’t extract'); },
      properties: async () => { const list = sel.length ? sel : isPath(app.tab.loc) ? [await api.describe(app.tab.loc)].filter(Boolean) : []; if (list.length) properties(app, list); },
      share: () => { if (paths.length) api.share(paths); }, reveal: () => { if (paths.length) api.reveal(paths[0]); },
      terminal: () => { const dir = sel.length === 1 && sel[0].isDir ? paths[0] : app.folder; if (dir) app.attempt('Couldn’t open Terminal', () => api.terminal(dir)); },
      quickLook: () => this.look(sel),
    };
    return actions[name]?.();
  }

  /** Space bar: Quick Look on a Mac, otherwise the preview pane. */
  look(sel) {
    if (!sel.length) return;
    if (this.app.isMac) api.quickLook(sel.find((e) => e.path === this.app.tab.focus)?.path || sel[0].path);
    else this.run('previewPane');
  }

  async viewEverywhere() {
    const { app } = this, view = { ...app.tab.view };
    const ok = await modal((close) => [
      h('div', { class: 'dialog-body' }, h('p', {}, 'Every folder will use the layout, sorting and grouping you see now. Views you chose for single folders are replaced.')),
      buttons(close, [{ label: 'Apply', value: true, primary: true, focus: true }, { label: 'Cancel', value: false }]),
    ], { title: 'Use this view for all folders?' });
    if (!ok) return;
    await app.set({ defaultView: view, folderViews: {} });
    for (const t of app.tabs) if (!t.search) { t.view = app.viewFor(t.loc); if (t !== app.tab) app.arrange(t, { keep: true }); }
    toast('This view now applies to all folders.');
  }
}
