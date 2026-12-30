// The window: tabs, locations, loading, and everything that acts on files.
import { api, basename, debounce, dirname, h, isPath, keyOf } from './dom.js';
import { collator, fmtCount, groupOf } from './format.js';
import { COLUMNS, FileView } from './file-view.js';
import { driveIcon, folderIcon, galleryIcon, homeIcon, macIcon, trashIcon } from './file-icons.js';
import { closeMenus, confirmBox, alertBox, toast } from './popup.js';
import { typeName, kindOf, isMedia } from '../shared/types.js';
import { parseQuery } from '../shared/query.js';
import { Commands } from './commands.js';
import { TitleBar, NavBar, StatusBar } from './chrome.js';
import { Sidebar } from './sidebar.js';
import { SidePane } from './pane.js';
import { homePage, macPage } from './pages.js';
import { listenForJobs } from './jobs.js';
import { listenForKeys, typing } from './keys.js';
import { bulkRename, properties } from './dialogs.js';

const $ = (id) => document.getElementById(id);
const VIRTUAL = { 'home:': 'Home', 'gallery:': 'Gallery', 'mac:': 'This Mac', 'trash:': 'Trash' };
const quote = (paths) => (paths.length === 1 ? `“${basename(paths[0])}”` : `these ${fmtCount(paths.length)}`);
let nextTab = 1;

class App {
  async start() {
    const boot = await api.boot();
    Object.assign(this, { settings: boot.settings, folders: boot.folders, isMac: boot.isMac, replaces: boot.replaces, foldersToo: boot.foldersToo, version: boot.version, history: boot.history });
    this.knownByPath = Object.fromEntries(Object.entries(boot.folders).map(([id, p]) => [p, id]));
    this.clip = { mode: boot.clip.mode, set: new Set(boot.clip.files) };
    this.tabs = []; this.closed = [];
    this.sizes = new Map(); this.sizing = new Set(); this.sizeQueue = [];
    this.widths = {};
    this.handlers = new Map(); this.early = new Map();
    this.drives = [];
    this.pendingSettings = new Map();
    this.paneSoon = debounce(() => this.pane.update(), 60);
    this.saveSession = debounce(() => this.set({ session: this.tabs.map((t) => ({ loc: t.loc, active: t === this.tab })) }), 500);

    this.listen();
    await this.loadDrives();
    this.view = new FileView(this);
    this.commands = new Commands(this);
    this.titleBar = new TitleBar(this);
    this.navBar = new NavBar(this);
    this.statusBar = new StatusBar(this);
    this.sidebar = new Sidebar(this);
    this.pane = new SidePane(this);
    listenForJobs(this);
    listenForKeys(this);
    this.applyTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    addEventListener('mouseup', (e) => { if (e.button === 3) this.run('back'); else if (e.button === 4) this.run('forward'); });

    const old = boot.restore && this.settings.restoreTabs ? this.settings.session.filter((s) => typeof s?.loc === 'string') : [];
    const first = boot.paths || (old.length ? old.map((s) => s.loc) : [this.settings.startPage]);
    for (const loc of first) this.tabs.push(this.makeTab(loc));
    this.activate(this.tabs[Math.max(0, old.findIndex((s) => s.active))] || this.tabs[0]);
    if (boot.select) this.locate(boot.select[0]);
    if (boot.command) this.run(boot.command, true);
  }

  listen() {
    const { on } = window.exploraa;
    on('task', (d) => {
      const fn = this.handlers.get(d.id);
      if (!fn) { if (this.early.size > 50) this.early.clear(); this.early.set(d.id, [...(this.early.get(d.id) || []), d]); return; }
      if (d.done) this.handlers.delete(d.id);
      fn(d);
    });
    on('changed', (dir) => {
      for (const t of this.tabs) if (t.loc === dir) { if (t === this.tab) this.refresh(); else t.stale = true; }
      this.sidebar.changed(dir);
      if (dir === '/Volumes') this.loadDrives().then(() => { this.sidebar.draw(); if (this.tab.loc === 'mac:') this.load(this.tab, { keep: true }); });
    });
    on('history', (s) => { this.history = s; this.commands.update(); });
    on('settings', (patch) => {
      const mine = Object.fromEntries(Object.entries(patch).filter(([k]) => !this.pendingSettings.get(k)));
      if (Object.keys(mine).length) { Object.assign(this.settings, mine); this.settingsChanged(Object.keys(mine)); }
    });
    on('clipboard', ({ mode, files }) => { this.clip = { mode, set: new Set(files) }; this.view.refreshMarks(); this.commands.update(); });
    on('window-state', (s) => { document.documentElement.classList.toggle('fullscreen', s.fullscreen); this.titleBar.setMaximized(s.maximized); });
    on('command', (id) => this.run(id, true));
    on('locate', (p) => this.locate(p));
    on('focus', () => {
      if (!this.tab) return;
      if (!isPath(this.tab.loc) && this.tab.loc !== 'gallery:') this.refresh();
      this.syncClipboard();
    });
  }

  /* ---------- settings ---------- */

  /** Applies and saves settings. Replies to our own change are ignored so quick changes never flicker. */
  async set(patch) {
    Object.assign(this.settings, patch);
    const keys = Object.keys(patch);
    for (const k of keys) this.pendingSettings.set(k, (this.pendingSettings.get(k) || 0) + 1);
    this.settingsChanged(keys);
    try { return await api.setSettings(patch); } finally {
      setTimeout(() => { for (const k of keys) this.pendingSettings.set(k, this.pendingSettings.get(k) - 1); }, 50);
    }
  }
  settingsChanged(keys) {
    const has = (...k) => k.some((x) => keys.includes(x));
    if (!this.tab) return;
    if (has('windowButtons')) this.titleBar.drawButtons();
    if (has('showHidden')) { for (const t of this.tabs) t.stale = true; this.refresh(); this.sidebar.reload(); }
    if (has('foldersFirst', 'folderSizes')) this.rearrange();
    if (has('compact', 'showCheckboxes', 'showExtensions', 'columns', 'singleClick')) this.redraw();
    if (has('pinned', 'showSidebar', 'sidebarWidth')) this.sidebar.draw();
    if (has('sidePane', 'paneWidth')) { this.pane.resize(); this.pane.update(); }
    if (has('galleryFolders') && this.tab.loc === 'gallery:') this.load(this.tab, {});
    if (has('recents', 'pinned', 'tips', 'trashTip') && this.tab.loc === 'home:') this.load(this.tab, { keep: true });
    this.commands.update();
  }
  applyTheme() { document.documentElement.classList.toggle('dark', matchMedia('(prefers-color-scheme: dark)').matches); }
  redraw() { if (!this.page) { this.view.clearNodes(); this.view.show(this.tab, { keep: true }); } }

  /* ---------- names of places ---------- */

  title(loc) {
    if (VIRTUAL[loc]) return VIRTUAL[loc];
    if (loc === this.folders.icloud) return 'iCloud Drive';
    return this.drives.find((d) => d.path === loc)?.name || basename(loc);
  }
  pretty(p) {
    const { home } = this.folders;
    return p === home ? '~' : p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p;
  }
  iconOf(loc) {
    if (loc === 'home:') return homeIcon();
    if (loc === 'gallery:') return galleryIcon();
    if (loc === 'mac:') return macIcon();
    if (loc === 'trash:') return trashIcon();
    const drive = this.drives.find((d) => d.path === loc);
    return drive ? driveIcon(drive.root) : folderIcon(this.knownByPath[loc] || 'plain');
  }
  /** The places leading to a location, outermost first. */
  trail(loc) {
    if (!isPath(loc)) return [loc];
    const { home, icloud } = this.folders;
    const top = icloud && (loc === icloud || loc.startsWith(`${icloud}/`)) ? icloud
      : loc === home || loc.startsWith(`${home}/`) ? home
        : this.drives.filter((d) => d.path !== '/' && (loc === d.path || loc.startsWith(`${d.path}/`))).map((d) => d.path)[0] || '/';
    const out = [];
    for (let p = loc; p !== top; p = dirname(p)) out.unshift(p);
    return [...(top === icloud ? [] : ['mac:']), top, ...out];
  }
  spaceChanged() { this.loadDrives().then(() => this.statusBar.update()); }
  async loadDrives() { this.drives = await api.drives().catch(() => []); }

  /* ---------- tabs ---------- */

  makeTab(loc) {
    return {
      id: nextTab++, loc, entries: [], items: [], groups: null, view: this.viewFor(loc), selected: new Set(), focus: null, anchor: null,
      shut: new Set(), scroll: [0, 0], search: null, message: null, back: [], forward: [], stale: true, load: 0,
    };
  }
  activate(tab) {
    if (this.tab === tab) return;
    this.view.commitRename();
    this.tab = tab;
    this.show();
    if (tab.stale) this.load(tab, { keep: tab.loaded });
    this.titleBar.draw(); this.navBar.draw(); this.sidebar.mark(); this.watch(); this.saveSession();
    if (tab.loc !== 'home:' && tab.loc !== 'mac:') this.view.el.focus({ preventScroll: true });
  }
  openTab(loc = this.settings.startPage, { background = false, after = true } = {}) {
    const tab = this.makeTab(loc);
    this.tabs.splice(after ? this.tabs.indexOf(this.tab) + 1 : this.tabs.length, 0, tab);
    if (background) { this.titleBar.draw(); this.saveSession(); this.watch(); } else this.activate(tab);
    return tab;
  }
  /** Opens folders behind the current tab, in the order given. */
  openTabs(paths) { for (const p of [...paths].reverse()) this.openTab(p, { background: true }); }
  closeTab(tab = this.tab) {
    if (this.tabs.length === 1) { api.window('close'); return; }
    this.stopTask(tab);
    const i = this.tabs.indexOf(tab);
    this.tabs.splice(i, 1);
    this.closed.push({ loc: tab.loc, i });
    if (tab === this.tab) this.activate(this.tabs[Math.min(i, this.tabs.length - 1)]);
    else { this.titleBar.draw(); this.saveSession(); this.watch(); }
  }
  reopenTab() {
    const last = this.closed.pop();
    if (!last) return;
    const tab = this.makeTab(last.loc);
    this.tabs.splice(last.i, 0, tab);
    this.activate(tab);
  }
  stepTab(by) { const n = this.tabs.length; this.activate(this.tabs[(this.tabs.indexOf(this.tab) + by + n) % n]); }
  watch() { api.watch([...new Set([...this.tabs.map((t) => t.loc).filter(isPath), ...this.sidebar.watched(), ...(this.isMac ? ['/Volumes'] : [])])]); }

  /* ---------- moving around ---------- */

  snapshot(tab) { return { loc: tab.loc, scroll: tab.scroll, focus: tab.focus, search: tab.search?.text || null }; }
  go(loc, { select, tab = this.tab } = {}) {
    if (tab.loc === loc && !tab.search) { if (select) this.load(tab, { keep: true, select }); return; }
    tab.back.push(this.snapshot(tab)); tab.forward = [];
    if (tab.back.length > 100) tab.back.shift();
    this.moveTo(tab, { loc, scroll: [0, 0] }, select);
  }
  /** Goes back or forward. What is passed on the way stays reachable from the other button. */
  jump(from, to, steps = 1) {
    const { tab } = this;
    if (tab[from].length < steps) return;
    const passed = tab[from].splice(-steps), next = passed.shift();
    const child = isPath(next.loc) && tab.loc.startsWith(next.loc === '/' ? '/' : `${next.loc}/`) ? tab.loc : null;
    tab[to].push(this.snapshot(tab), ...passed.reverse());
    this.moveTo(tab, next, next.focus ? [next.focus] : child ? [child] : null);
  }
  moveTo(tab, { loc, scroll, search }, select) {
    if (tab === this.tab) this.view.commitRename();
    this.stopTask(tab);
    Object.assign(tab, { loc, scroll, search: null, entries: [], items: [], groups: null, shut: new Set(), selected: new Set(), focus: null, anchor: null, message: null, view: this.viewFor(loc), loaded: false });
    if (tab === this.tab) { this.stopSizing(); this.navBar.draw(); this.sidebar.mark(); }
    if (search) { tab.search = { text: search }; this.startSearch(tab); } else this.load(tab, { select, scroll });
    this.titleBar.draw(); this.watch(); this.saveSession();
  }
  /** Shows a file in its folder: in this tab if the folder is open here already, else in a tab of its own. */
  locate(p) {
    const dir = dirname(p);
    if (this.tab.loc !== dir || this.tab.search) this.openTab(dir);
    this.load(this.tab, { select: [p] });
    this.view.el.focus({ preventScroll: true });
  }
  up() {
    const { loc } = this.tab;
    if (this.tab.search) return this.clearSearch();
    const trail = this.trail(loc);
    if (loc === 'mac:') return this.go('home:');
    if (trail.length > 1) this.go(trail.at(-2), { select: [loc] });
  }

  /* ---------- loading ---------- */

  taskFor(tab, id, fn) {
    tab.task = id;
    this.handlers.set(id, fn);
    const early = this.early.get(id) || [];
    this.early.delete(id);
    for (const d of early) { if (d.done) this.handlers.delete(id); fn(d); }
  }
  stopTask(tab) { if (tab.task) { api.cancelTask(tab.task); this.handlers.delete(tab.task); tab.task = null; } tab.load++; this.setBusy(tab, false); }
  setBusy(tab, on) { tab.busy = on; if (tab === this.tab) this.navBar.busy(on); }

  /** Reads the tab's location. `keep` refreshes in place: scroll and selection stay. */
  async load(tab, { keep = false, select, scroll } = {}) {
    if (tab.search && !tab.search.local) { if (!keep) this.startSearch(tab); else tab.stale = false; return; }
    const { loc } = tab;
    this.stopTask(tab);
    const turn = tab.load;
    tab.stale = false;
    const slow = setTimeout(() => this.setBusy(tab, true), 200);
    const current = () => tab.load === turn;
    try {
      if (loc === 'home:' || loc === 'mac:') {
        if (loc === 'mac:') await this.loadDrives();
        if (!current()) return;
        tab.loaded = true;
        if (tab === this.tab) this.show();
        return;
      }
      if (loc === 'gallery:') {
        const seen = keep ? [] : tab.entries = [];
        const id = await api.gallery();
        if (!current()) { api.cancelTask(id); return; }
        this.setBusy(tab, true);
        const redraw = debounce(() => { if (current()) this.arrange(tab, { keep: true }); }, 60);
        this.taskFor(tab, id, (d) => {
          if (d.entries) { seen.push(...d.entries); if (!keep) redraw(); }
          if (!d.done) return;
          redraw.cancel(); tab.task = null; tab.entries = seen; tab.loaded = true;
          tab.message = seen.length ? null : ['No photos or videos found.', h('br'), 'Choose which folders the Gallery shows in Settings.'];
          this.setBusy(tab, false); this.arrange(tab, { keep: true });
        });
        return;
      }
      let entries;
      if (loc === 'trash:') {
        const t = await api.listTrash();
        entries = t.entries;
        if (!current()) return;
        tab.message = t.denied ? this.permissionMessage('macOS hides the Trash from apps until you allow it.') : 'The Trash is empty.';
      } else {
        entries = await api.list(loc, { hidden: this.settings.showHidden });
        if (!current()) return;
        tab.message = 'This folder is empty.';
      }
      if (!keep) this.suitPhotos(tab, entries);
      tab.entries = entries; tab.loaded = true; tab.failed = false;
      this.arrange(tab, { keep, select, scroll });
    } catch (e) {
      if (!current()) return;
      if (keep && isPath(loc) && ['ENOENT', 'ENOTDIR'].includes(e.code) && tab === this.tab) return this.leaveMissing(tab);
      tab.entries = []; tab.loaded = true; tab.failed = true;
      tab.message = e.code === 'EPERM' || e.code === 'EACCES' ? this.permissionMessage(`You don’t have permission to open “${this.title(loc)}”.`)
        : e.code === 'ENOENT' ? `“${this.title(loc)}” can’t be found. It may have been moved, renamed or disconnected.` : e.message;
      this.arrange(tab, {});
    } finally {
      clearTimeout(slow);
      if (current() && !tab.task) this.setBusy(tab, false);
    }
  }
  /** Folders that hold mostly pictures open with thumbnails, unless you chose a view for them. */
  suitPhotos(tab, entries) {
    if (!isPath(tab.loc) || this.settings.folderViews[tab.loc]) return;
    const files = entries.filter((e) => !e.isDir), photos = files.filter((e) => ['image', 'video'].includes(kindOf(e)));
    if (files.length && photos.length >= files.length * 0.7) tab.view.mode = 'l';
  }
  permissionMessage(text) {
    return [text, this.isMac ? h('div', {}, h('button', { class: 'btn', onclick: () => api.privacySettings() }, 'Open Privacy settings')) : null].filter(Boolean);
  }
  /** The open folder was deleted or its disk removed: go to the nearest folder that still exists. */
  async leaveMissing(tab) {
    let p = tab.loc;
    while (p !== '/' && !(await api.describe(p))) p = dirname(p);
    if (tab.loc.startsWith('/Volumes/') && p === '/Volumes') p = 'mac:';
    toast(`“${this.title(tab.loc)}” is no longer there.`);
    this.moveTo(tab, { loc: p, scroll: [0, 0] });
  }

  refresh({ select } = {}) {
    if (this.view.renaming) { this.refreshAfterRename = true; return Promise.resolve(); }
    return this.load(this.tab, { keep: true, select });
  }

  viewFor(loc, searching = false) {
    const saved = this.settings.folderViews[searching ? 'search:' : loc];
    if (saved) return { ...this.settings.defaultView, ...saved };
    if (searching) return { ...this.settings.defaultView, mode: 'details', group: 'none' };
    if (loc === 'gallery:') return { mode: 'l', sort: 'mtime', desc: true, group: 'month' };
    if (loc === 'trash:') return { mode: 'details', sort: 'deleted', desc: true, group: 'none' };
    if (['pictures', 'videos'].includes(this.knownByPath?.[loc])) return { ...this.settings.defaultView, mode: 'l' };
    return { ...this.settings.defaultView };
  }

  /** Sorts and groups what was read, then draws it. */
  arrange(tab, { keep = false, select, scroll } = {}) {
    const { sort, desc, group } = tab.view;
    let list = tab.entries;
    if (tab.search?.local) list = list.filter(parseQuery(tab.search.text));
    const first = this.settings.foldersFirst;
    const size = (e) => (e.isDir ? this.sizes.get(e.path) ?? -1 : e.size ?? -1);
    const by = {
      name: null, mtime: (a, b) => a.mtime - b.mtime, btime: (a, b) => a.btime - b.btime, size: (a, b) => size(a) - size(b), type: (a, b) => collator.compare(typeName(a), typeName(b)),
      folder: (a, b) => collator.compare(dirname(a.path), dirname(b.path)), origin: (a, b) => collator.compare(a.origin || '', b.origin || ''), deleted: (a, b) => (a.deleted || 0) - (b.deleted || 0),
    }[sort];
    const sign = desc ? -1 : 1;
    const compare = (a, b) => (first && a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : 0) || (by ? sign * by(a, b) || collator.compare(a.name, b.name) : sign * collator.compare(a.name, b.name));
    list = [...list].sort(compare);
    tab.groups = null;
    if (group !== 'none' && list.length) {
      const buckets = new Map();
      for (const e of list) {
        const [order, label] = groupOf(e, group, this.settings.folderSizes ? this.sizes : null);
        if (!buckets.has(label)) buckets.set(label, { order, label, items: [] });
        buckets.get(label).items.push(e);
      }
      const newestFirst = group === 'mtime' || group === 'month';
      const flip = (sort === group || (newestFirst && sort === 'mtime')) && (newestFirst ? !desc : desc) ? -1 : 1;
      const sorted = [...buckets.values()].sort((a, b) => flip * (typeof a.order === 'number' ? a.order - b.order : collator.compare(a.order, b.order)));
      let start = 0;
      tab.groups = sorted.map((g) => { const out = { label: g.label, start, count: g.items.length }; start += g.items.length; return out; });
      list = sorted.flatMap((g) => g.items);
    }
    tab.items = list;
    const paths = new Set(list.map((e) => e.path));
    tab.selected = new Set([...tab.selected].filter((p) => paths.has(p)));
    if (!paths.has(tab.focus)) tab.focus = null;
    if (!paths.has(tab.anchor)) tab.anchor = tab.focus;
    if (scroll) tab.scroll = scroll;
    if (tab !== this.tab) return;
    this.show({ keep });
    if (select?.length) this.view.select(select, { reveal: !scroll || (scroll[0] === 0 && scroll[1] === 0) });
    else this.selectionChanged();
    if (this.settings.folderSizes && sort === 'size') this.measureVisible(list.filter((e) => e.isDir).map((e) => e.path));
  }
  rearrange() { if (!this.page) this.arrange(this.tab, { keep: true }); }

  /** Puts the tab's page or file list on screen. */
  show({ keep = false } = {}) {
    const { tab } = this, content = $('content');
    const page = tab.search ? null : { 'home:': homePage, 'mac:': macPage }[tab.loc];
    if (page) {
      const scroll = this.page?.loc === tab.loc ? this.page.el.scrollTop : 0;
      const el = page(this);
      this.page = { loc: tab.loc, el };
      content.replaceChildren(el);
      el.scrollTop = scroll;
      this.selectionChanged();
      return;
    }
    this.page = null;
    if (this.view.el.parentNode !== content) content.replaceChildren(this.view.el);
    this.view.show(tab, { keep });
    this.selectionChanged();
  }

  /* ---------- search ---------- */

  search(text) {
    const { tab } = this;
    if (!text.trim()) return this.clearSearch();
    if (tab.search?.text === text) return;
    const local = tab.loc === 'gallery:' || tab.loc === 'trash:';
    if (!tab.search && !local) { tab.before = { scroll: tab.scroll, focus: tab.focus }; }
    tab.search = { text, local };
    if (local) { tab.scroll = [0, 0]; tab.message = 'Nothing matches your search.'; this.arrange(tab); } else this.startSearch(tab);
    this.titleBar.draw();
  }
  async startSearch(tab) {
    this.stopTask(tab);
    const turn = tab.load;
    tab.stale = false; tab.entries = []; tab.scroll = [0, 0]; tab.selected = new Set(); tab.focus = null;
    tab.view = this.viewFor(tab.loc, true);
    tab.message = 'Searching…';
    this.arrange(tab);
    this.setBusy(tab, true);
    const root = isPath(tab.loc) ? tab.loc : this.folders.home;
    const id = await api.search(root, tab.search.text, { hidden: this.settings.showHidden });
    if (tab.load !== turn) { api.cancelTask(id); return; }
    let timer = null;
    const redraw = () => { timer = null; this.arrange(tab, { keep: true }); };
    this.taskFor(tab, id, (d) => {
      if (d.entries) { tab.entries.push(...d.entries); timer ||= setTimeout(redraw, 120); }
      if (!d.done) return;
      clearTimeout(timer);
      tab.task = null;
      tab.message = d.error || 'Nothing matches your search.';
      this.setBusy(tab, false); redraw();
      if (d.truncated) toast('Showing the first 10,000 results. Add words or filters to narrow it down.');
    });
  }
  clearSearch() {
    const { tab } = this;
    this.navBar.clearSearch();
    if (!tab.search) return;
    const { before, search } = tab;
    this.stopTask(tab);
    tab.search = null; tab.view = this.viewFor(tab.loc);
    this.titleBar.draw();
    if (search.local) { tab.message = null; this.load(tab, { keep: true }); return; }
    tab.entries = []; tab.items = [];
    this.load(tab, { scroll: before?.scroll, select: before?.focus ? [before.focus] : null });
  }

  /* ---------- views and columns ---------- */

  columnsFor(tab) {
    const base = this.settings.columns;
    const width = (id) => ({ id, width: this.widths[id] || base.find((c) => c.id === id)?.width || COLUMNS[id].width });
    if (tab.loc === 'trash:') return ['name', 'origin', 'deleted', 'type', 'size'].map(width);
    if (tab.search) return ['name', 'folder', 'mtime', 'type', 'size'].map(width);
    return base;
  }
  resizeColumn(id, w) {
    const c = this.settings.columns.find((x) => x.id === id);
    if (c) c.width = Math.round(w); else this.widths[id] = Math.round(w);
  }
  saveColumns() { this.set({ columns: this.settings.columns }); }
  setView(patch) {
    const { tab } = this;
    Object.assign(tab.view, patch);
    const key = tab.search && !tab.search.local ? 'search:' : tab.loc;
    const { [key]: _old, ...others } = this.settings.folderViews;
    this.set({ folderViews: { ...others, [key]: { ...tab.view } } });
    if (this.page) return;
    if (patch.mode) this.view.clearNodes();
    if (patch.group) tab.shut = new Set();
    this.arrange(tab, { keep: true });
    if (tab.focus) this.view.reveal(tab.focus);
  }
  sortBy(sort, desc = sort === this.tab.view.sort ? this.tab.view.desc : ['mtime', 'btime', 'size', 'deleted'].includes(sort)) { this.setView({ sort, desc }); }

  /* ---------- folder sizes ---------- */

  measureVisible(paths) {
    const dirs = new Set(this.tab.items.filter((e) => e.isDir).map((e) => e.path));
    for (const p of paths) if (dirs.has(p) && !this.sizes.has(p) && !this.sizing.has(p)) { this.sizing.add(p); this.sizeQueue.push(p); }
    this.measureNext();
  }
  async measureNext() {
    if (this.measuring || !this.sizeQueue.length) return;
    const p = this.sizeQueue.shift();
    this.measuring = p;
    const id = await api.measure([p]);
    if (this.measuring !== p) { api.cancelTask(id); return; }
    this.measuringTask = id;
    this.taskFor({}, id, (d) => {
      if (!d.done) return;
      this.measuring = null; this.sizing.delete(p);
      if (d.total) {
        this.sizes.set(p, d.total.size); this.view.updateSize(p); this.statusBar.update();
        if (this.tab.view.sort === 'size' && !this.sizeQueue.length) this.rearrange();
      }
      this.measureNext();
    });
  }
  stopSizing() {
    if (this.measuringTask) { api.cancelTask(this.measuringTask); this.handlers.delete(this.measuringTask); }
    this.measuring = this.measuringTask = null; this.sizeQueue = []; this.sizing.clear();
  }

  /* ---------- selection ---------- */

  selection() { return this.page || !this.tab ? [] : this.tab.items.filter((e) => this.tab.selected.has(e.path)); }
  selectionChanged() { this.commands.update(); this.statusBar.update(); this.paneSoon(); }

  /** The folder new files go into, or null in places like Home or search results. */
  get folder() { return this.tab && isPath(this.tab.loc) && !this.tab.search && !this.tab.failed ? this.tab.loc : null; }

  /* ---------- actions ---------- */

  run(id, fromMenu = false) { return this.commands.run(id, fromMenu); }

  /** Runs something that can fail and explains the failure. */
  async attempt(title, fn) {
    try { return await fn(); } catch (e) { await alertBox(title, e.message); return undefined; }
  }

  async openEntries(entries) {
    if (!entries.length) return;
    if (this.tab.loc === 'trash:') return properties(this, entries);
    const dirs = entries.filter((e) => e.isDir), files = entries.filter((e) => !e.isDir);
    const broken = files.find((e) => e.broken);
    if (broken) return alertBox('This link is broken', `The item that “${broken.name}” points to can’t be found.`);
    if (dirs.length === 1 && !files.length) this.go(dirs[0].path);
    else this.openTabs(dirs.map((d) => d.path));
    if (files.length && this.settings.photoViewer && files.every(isMedia)) return this.viewMedia(files);
    if (files.length > 15 && !(await confirmBox(`Open ${fmtCount(files.length, 'file')}?`, 'Opening this many files at once may take a while.', 'Open'))) return;
    if (files.length) await this.attempt('This file couldn’t be opened', () => api.open(files.map((e) => e.path)));
  }
  /** One picture, video or song opens with the whole folder behind it, so the arrow keys move through all of them. */
  viewMedia(files) {
    const all = files.length === 1 ? this.tab.items.filter(isMedia) : files;
    const list = all.some((e) => e.path === files[0].path) ? all : files;
    this.pane.media?.el.pause();                           // not two sounds at once
    api.viewer(list.map(({ path, name, ext, mtime, size }) => ({ path, name, ext, mtime, size })), Math.max(0, list.findIndex((e) => e.path === files[0].path)));
  }

  async transfer(kind, paths, dir) {
    if (!paths.length) return;
    const r = await this.attempt(`Couldn’t ${kind} the files`, () => api.transfer(kind, paths, dir));
    if (r?.created.length && this.tab.loc === dir && !this.tab.search) await this.refresh({ select: r.created });
    else this.refresh();
    this.spaceChanged();
    return r;
  }
  async syncClipboard() {
    const c = await api.getClipboard();
    this.clip = { mode: c.mode, set: new Set(c.files) };
    this.view.refreshMarks(); this.commands.update();
  }
  async paste(dir = this.folder) {
    if (!dir) return;
    const { mode, files } = await api.getClipboard();
    if (!files.length) return;
    const r = await this.transfer(mode === 'cut' ? 'move' : 'copy', files, dir);
    if (mode === 'cut' && r) api.setClipboard(null, []);
  }

  async trash(paths) {
    if (!paths.length) return;
    if (this.tab.loc === 'trash:') return this.remove(paths);
    if (this.settings.confirmTrash && !(await confirmBox('Move to Trash', `Move ${quote(paths)} to the Trash?`, 'Move to Trash'))) return;
    const next = this.neighbour(paths);
    const r = await this.attempt('Couldn’t delete', () => api.trash(paths));
    if (!r) return;
    await this.refresh({ select: next && !this.page ? [next] : null });
    if (r.failed.length) await alertBox('Some items couldn’t be deleted', r.failed.length === 1 ? `${basename(r.failed[0].path)}: ${r.failed[0].message}` : `${fmtCount(r.failed.length)} stayed where they were. ${r.failed[0].message}`);
    else toast(`${r.count === 1 ? `“${basename(paths[0])}”` : fmtCount(r.count)} moved to Trash`, { label: 'Undo', run: () => this.run('undo') });
  }
  async remove(paths) {
    if (!paths.length || !(await confirmBox('Delete permanently', `Permanently delete ${quote(paths)}? This can’t be undone.`, 'Delete', true))) return;
    const next = this.neighbour(paths);
    await this.attempt('Couldn’t delete', () => api.remove(paths));
    this.refresh({ select: next ? [next] : null }); this.spaceChanged();
  }
  /** What to select once these are gone, so deleting one after another needs no mouse. */
  neighbour(paths) {
    const gone = new Set(paths), { items, groups, shut } = this.tab;
    const last = items.findLastIndex((e) => gone.has(e.path));
    if (last < 0) return null;
    const seen = groups && shut.size ? new Set(groups.filter((g) => !shut.has(g.label)).flatMap((g) => items.slice(g.start, g.start + g.count))) : null;      // not in a folded group
    const good = (e) => !gone.has(e.path) && (!seen || seen.has(e));
    return (items.slice(last + 1).find(good) || items.slice(0, last).findLast(good))?.path;
  }
  async emptyTrash() {
    const { entries } = await api.listTrash();
    if (!entries.length) return toast('The Trash is already empty.');
    if (!(await confirmBox('Empty Trash', `Permanently delete ${entries.length === 1 ? `“${entries[0].name}”` : `all ${fmtCount(entries.length)}`} in the Trash? This can’t be undone.`, 'Empty Trash', true))) return;
    await this.attempt('Couldn’t empty the Trash', () => api.remove(entries.map((e) => e.path)));
    if (this.tab.loc === 'trash:') this.refresh();
    this.spaceChanged();
  }
  async restore(paths) {
    const r = await this.attempt('Couldn’t restore', () => api.restore(paths));
    if (!r) return;
    this.refresh();
    if (r.unknown.length) alertBox('Original location unknown', `${r.unknown.length === 1 ? `“${basename(r.unknown[0])}” was` : `${fmtCount(r.unknown.length)} were`} deleted with another app, so Exploraá doesn’t know where ${r.unknown.length === 1 ? 'it' : 'they'} came from. Drag or cut ${r.unknown.length === 1 ? 'it' : 'them'} out of the Trash, or use Put Back in Finder.`);
    else if (r.failed.length) alertBox('Some items couldn’t be restored', r.failed[0].message);
    else toast(`${fmtCount(r.restored.length)} restored`);
  }

  async create(name, isDir) {
    const dir = this.folder;
    if (!dir) return;
    const p = await this.attempt(`Couldn’t create ${isDir ? 'a folder' : 'the file'}`, () => api.create(dir, name, isDir));
    if (!p || this.tab.loc !== dir) return;
    await this.refresh({ select: [p] });
    this.view.startRename(p);
  }
  rename() {
    const sel = this.selection();
    if (!sel.length || this.tab.loc === 'trash:') return;
    if (sel.length > 1) return bulkRename(this, sel);
    this.view.startRename(sel[0].path);
  }
  async renameTo(entry, name, select) {
    try {
      const p = await api.rename(entry.path, name);
      this.refreshAfterRename = false;
      const e = await api.describe(p);
      if (this.tab.search && e) { this.tab.entries = this.tab.entries.map((x) => (x.path === entry.path ? e : x)); this.arrange(this.tab, { keep: true, select: select ? [p] : null }); } else await this.refresh({ select: select ? [p] : null });
    } catch (e) {
      await alertBox('Couldn’t rename', e.message);
      if (this.tab.items.some((x) => x.path === entry.path)) this.view.startRename(entry.path);
    }
  }
  afterRename() { if (this.refreshAfterRename) { this.refreshAfterRename = false; this.refresh(); } }

  async step(which) {
    if (!this.history[which]) return;
    const label = this.history[which];
    try { await api[which](); toast(`${which === 'undo' ? 'Undid' : 'Redid'} ${label}`); } catch (e) { alertBox(`Couldn’t ${which} ${label}`, e.message); }
    this.refresh();
  }

  togglePin(paths) {
    const pinned = this.settings.pinned || [];
    const all = paths.every((p) => pinned.includes(p));
    this.set({ pinned: all ? pinned.filter((p) => !paths.includes(p)) : [...pinned, ...paths.filter((p) => !pinned.includes(p))] });
  }
  contextMenu(x, y) { closeMenus(); this.commands.contextMenu(x, y); }
  columnMenu(x, y) { this.commands.columnMenu(x, y); }

  /** On a Mac, lets Ctrl+C, Ctrl+V and friends work in text fields too, as they do on Windows. */
  editingKeys(ev) {
    if (!this.isMac || !ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    const key = keyOf(ev).toLowerCase(), role = { c: 'copy', x: 'cut', v: 'paste', a: 'selectAll', z: ev.shiftKey ? 'redo' : 'undo', y: 'redo' }[key];
    if (!role) return false;
    ev.preventDefault(); api.editRole(role);
    return true;
  }
  typing() { return typing(); }
}

const app = new App();
app.start().catch((e) => { console.error(e); alertBox('Exploraá couldn’t start', e.message); });
if (location.hash === '#test') window.app = app;
