// The navigation pane: Home, pinned folders and the folder tree.
import { api, clamp, dirname, h, icon, isPath, splitter } from './dom.js';
import { showMenu } from './popup.js';
import * as dnd from './dnd.js';

export class Sidebar {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('sidebar');
    this.split = document.getElementById('split-left');
    this.open = new Set(['mac:']);
    this.children = new Map();
    this.el.addEventListener('keydown', (e) => this.key(e));
    this.el.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.node')) return;
      e.preventDefault();
      showMenu([{ label: 'Hide navigation pane', run: () => app.set({ showSidebar: false }) }, { label: 'Settings', icon: 'settings', run: () => app.run('settings') }], { x: e.clientX, y: e.clientY });
    });
    // Folders dropped on an empty part of the pane are pinned.
    this.el.addEventListener('dragover', (e) => {
      if (e.defaultPrevented || !dnd.dragging().length || e.target.closest('.node')) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move'; dnd.hint(e, 'Pin to sidebar');
    });
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget)) dnd.hint(); });
    this.el.addEventListener('drop', async (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault(); dnd.hint(); dnd.received(e);
      const found = (await api.describeAll([...dnd.dragging()])).filter((x) => x.isDir).map((x) => x.path);
      const fresh = found.filter((p) => !app.settings.pinned.includes(p));
      if (fresh.length) app.set({ pinned: [...app.settings.pinned, ...fresh] });
    });
    const width = (w) => { app.settings.sidebarWidth = clamp(Math.round(w), 150, Math.max(150, Math.min(520, innerWidth - 320))); this.el.style.width = `${app.settings.sidebarWidth}px`; };
    splitter(this.split, { start: () => app.settings.sidebarWidth, move: (from, dx) => width(from + dx), end: () => app.set({ sidebarWidth: app.settings.sidebarWidth }), reset: () => app.set({ sidebarWidth: 232 }) });
    this.draw();
  }

  roots() { return [this.app.folders.home, ...this.app.drives.map((d) => d.path)]; }
  watched() { return this.el.hidden || !this.open.has('mac:') ? [] : [...this.open].filter((p) => isPath(p) && this.children.has(p)); }

  draw() {
    const { app } = this, { showSidebar, sidebarWidth, pinned } = app.settings;
    this.el.hidden = this.split.hidden = !showSidebar;
    this.el.style.width = `${sidebarWidth}px`;
    if (!showSidebar) return;
    const focused = document.activeElement?.closest?.('.node')?.dataset, scroll = this.el.scrollTop;
    const sep = () => h('div', { class: 'side-sep' });
    const tree = (loc, depth) => [this.node(loc, { depth, twist: true }), ...(this.open.has(loc) ? (loc === 'mac:' ? this.roots() : this.children.get(loc) || []).flatMap((p) => tree(p, depth + 1)) : [])];
    this.el.replaceChildren(
      this.node('home:'), this.node('gallery:'), app.folders.icloud ? this.node(app.folders.icloud) : '', sep(),
      ...(pinned || []).map((p) => this.node(p, { pin: true })), sep(), ...tree('mac:', 0), sep(), this.node('trash:'),
    );
    this.el.scrollTop = scroll;
    if (focused) [...this.el.querySelectorAll('.node')].find((n) => n.dataset.key === focused.key)?.focus({ preventScroll: true });
    this.mark();
  }

  node(loc, { depth = 0, twist = false, pin = false } = {}) {
    const { app } = this;
    const el = h('div', {
      class: 'node', tabindex: '-1', role: 'treeitem', data: { loc, key: `${pin ? 'pin' : twist ? 'tree' : 'top'}:${loc}` }, title: isPath(loc) ? app.pretty(loc) : null, draggable: pin,
      style: { paddingLeft: `${(twist ? 6 : 14) + depth * 14}px` },
    },
    twist ? h('span', { class: `twist${this.open.has(loc) ? ' open' : ''}`, style: { flex: 'none' }, onclick: (e) => { e.stopPropagation(); this.toggle(loc); } }, icon('chevron_right', 12)) : null,
    h('img', { src: app.iconOf(loc), alt: '', draggable: false }), h('span', {}, app.title(loc)), pin ? h('span', { class: 'pinned', style: { flex: 'none' } }, icon('pin', 12)) : null);
    if (twist) el.setAttribute('aria-expanded', this.open.has(loc));
    el.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey) app.openTab(loc, { background: true }); else app.go(loc); });
    el.addEventListener('dblclick', () => { if (twist) this.toggle(loc); });
    el.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); app.openTab(loc, { background: true }); } });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.menu(loc, e.clientX, e.clientY); });
    if (pin) {
      el.addEventListener('dragstart', (e) => { this.moving = loc; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-pin', loc); });
      el.addEventListener('dragend', () => { this.moving = null; this.draw(); });
      el.addEventListener('dragover', (e) => {
        if (!this.moving) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (this.moving === loc) return;
        const from = [...this.el.children].find((n) => n.dataset.key === `pin:${this.moving}`), r = el.getBoundingClientRect();
        el[e.clientY < r.top + r.height / 2 ? 'before' : 'after'](from);
      });
      el.addEventListener('drop', (e) => {
        if (!this.moving) return;
        e.preventDefault(); e.stopImmediatePropagation();
        this.moving = null;
        app.set({ pinned: [...this.el.children].filter((n) => n.dataset.key?.startsWith('pin:')).map((n) => n.dataset.loc) });
      });
    }
    dnd.target(el, () => (isPath(loc) || loc === 'trash:' ? loc : null), app, { hover: twist ? () => { if (!this.open.has(loc)) this.toggle(loc); } : undefined });
    return el;
  }

  /** Highlights one entry for the current folder: the pinned one if there is one, else the one in the tree. */
  mark() {
    const { loc } = this.app.tab || {}, nodes = [...this.el.querySelectorAll('.node')];
    const now = nodes.find((n) => n.dataset.loc === loc);
    for (const n of nodes) { n.classList.toggle('on', n === now); n.tabIndex = n === (now || nodes[0]) ? 0 : -1; }
  }

  async toggle(loc, on = !this.open.has(loc)) {
    if (on) { this.open.add(loc); if (isPath(loc)) await this.fetch(loc); } else this.open.delete(loc);
    this.draw(); this.app.watch();
  }
  async fetch(loc) { this.children.set(loc, (await api.folders(loc, { hidden: this.app.settings.showHidden }).catch(() => [])).map((d) => d.path)); }
  async changed(dir) { if (this.open.has(dir)) { await this.fetch(dir); this.draw(); } }
  async reload() { await Promise.all([...this.open].filter(isPath).map((p) => this.fetch(p))); this.draw(); }

  key(e) {
    const nodes = [...this.el.querySelectorAll('.node')], el = document.activeElement.closest('.node'), i = nodes.indexOf(el);
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const { loc } = el.dataset, inTree = el.dataset.key.startsWith('tree:'), open = this.open.has(loc);
    if (e.key === 'ArrowDown') nodes[i + 1]?.focus();
    else if (e.key === 'ArrowUp') nodes[i - 1]?.focus();
    else if (e.key === 'Home') nodes[0].focus();
    else if (e.key === 'End') nodes.at(-1).focus();
    else if (e.key === 'ArrowRight') { if (inTree && !open) this.toggle(loc); else if (inTree) nodes[i + 1]?.focus(); } else if (e.key === 'ArrowLeft') {
      if (inTree && open) this.toggle(loc);
      else if (inTree && loc !== 'mac:') (nodes.find((n) => n.dataset.key === `tree:${dirname(loc)}` && !this.roots().includes(loc)) || nodes.find((n) => n.dataset.key === 'tree:mac:')).focus();
    } else if (e.key === 'Enter' || e.key === ' ') this.app.go(loc);
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { const r = el.getBoundingClientRect(); this.menu(loc, r.left + 40, r.bottom); } else return;
    e.preventDefault(); e.stopPropagation();
  }

  menu(loc, x, y) {
    const { app } = this, drive = app.drives.find((d) => d.path === loc && !d.root), pinned = app.settings.pinned.includes(loc);
    showMenu([
      { label: 'Open', icon: 'folder_open', run: () => app.go(loc) }, { label: 'Open in new tab', icon: 'tab_add', run: () => app.openTab(loc) }, { label: 'Open in new window', icon: 'window_new', run: () => api.newWindow([loc]) }, '-',
      loc === 'trash:' && { label: 'Empty Trash', icon: 'delete', run: () => app.emptyTrash() },
      isPath(loc) && { label: pinned ? 'Unpin from sidebar' : 'Pin to sidebar', icon: pinned ? 'pin_off' : 'pin', run: () => app.togglePin([loc]) },
      isPath(loc) && { label: 'Copy as path', icon: 'link', run: () => api.copyText(loc) },
      drive && { label: 'Eject', icon: 'arrow_eject', run: () => app.attempt('Couldn’t eject the disk', async () => { await api.eject(loc); await app.loadDrives(); this.draw(); }) },
      isPath(loc) && '-', isPath(loc) && { label: 'Properties', icon: 'info', run: async () => { const e = await api.describe(loc); if (e) (await import('./dialogs.js')).properties(app, [e]); } },
    ], { x, y });
  }
}
