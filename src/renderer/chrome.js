// The frame around the files: tabs and window buttons, the address row, and the status bar.
import { api, clamp, debounce, dirname, h, icon, isPath } from './dom.js';
import { fmtBytes, fmtCount, fmtSize } from './format.js';
import { closeMenus, showMenu, toast } from './popup.js';
import { folderIcon } from './file-icons.js';
import * as dnd from './dnd.js';

const $ = (id) => document.getElementById(id);

export class TitleBar {
  constructor(app) {
    this.app = app;
    this.tabs = $('tabs');
    this.nodes = new Map();
    this.add = h('button', { id: 'newtab', title: 'New tab (Ctrl+T)', 'aria-label': 'New tab', onclick: () => app.run('newTab') }, icon('add', 16));
    this.tabs.append(this.add);
    this.tabs.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > 20 && app.tabs.length > 1) app.stepTab(Math.sign(e.deltaY)); }, { passive: true });
    this.maximized = false;
    this.drawButtons();
  }
  drawButtons() {
    const { app } = this;
    document.documentElement.classList.toggle('mac-buttons', app.isMac && app.settings.windowButtons === 'mac');
    const b = (action, name, label) => h('button', { 'aria-label': label, title: label, tabindex: '-1', onclick: () => api.window(action) }, icon(name, 16));
    $('winbtns').replaceChildren(b('minimize', 'subtract', 'Minimize'), b('maximize', this.maximized ? 'square_multiple' : 'maximize', this.maximized ? 'Restore' : 'Maximize'), b('close', 'dismiss', 'Close'));
  }
  setMaximized(on) { if (on !== this.maximized) { this.maximized = on; this.drawButtons(); } }

  draw() {
    const { app } = this;
    if (!app.tab) return;
    for (const [tab, node] of this.nodes) if (!app.tabs.includes(tab)) { node.remove(); this.nodes.delete(tab); }
    app.tabs.forEach((tab, i) => {
      let node = this.nodes.get(tab);
      if (!node) { node = this.build(tab); this.nodes.set(tab, node); }
      const label = tab.search ? `${tab.search.text} – ${app.title(tab.loc)}` : app.title(tab.loc);
      node.querySelector('span').textContent = label;
      node.title = isPath(tab.loc) ? app.pretty(tab.loc) : label;
      const src = app.iconOf(tab.loc), img = node.querySelector('img');
      if (img.getAttribute('src') !== src) img.src = src;
      node.classList.toggle('active', tab === app.tab);
      node.setAttribute('aria-selected', tab === app.tab);
      if (this.tabs.children[i] !== node) this.tabs.insertBefore(node, this.tabs.children[i]);
    });
    this.tabs.append(this.add);
    document.title = `${app.title(app.tab.loc)} – Exploraá`;
  }
  build(tab) {
    const { app } = this;
    const x = h('button', { class: 'x', 'aria-label': 'Close tab', title: 'Close tab (Ctrl+W)', tabindex: '-1', onclick: (e) => { e.stopPropagation(); app.closeTab(tab); } }, icon('dismiss', 12));
    const node = h('div', { class: 'tab', role: 'tab' }, h('img', { alt: '', draggable: false }), h('span'), x);
    node.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); app.closeTab(tab); } });
    node.addEventListener('contextmenu', (e) => { e.preventDefault(); this.menu(tab, e); });
    node.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('.x') || (e.ctrlKey && app.isMac)) return;
      app.activate(tab);
      let moved = false;
      const x0 = e.clientX;
      node.setPointerCapture(e.pointerId);
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 6) return;
        moved = true;
        const others = app.tabs.filter((t) => t !== tab);
        let to = others.filter((t) => { const r = this.nodes.get(t).getBoundingClientRect(); return r.left + r.width / 2 < ev.clientX; }).length;
        to = clamp(to, 0, others.length);
        if (others.length && app.tabs.indexOf(tab) !== to) { others.splice(to, 0, tab); app.tabs = others; this.draw(); app.saveSession(); }
      };
      node.addEventListener('pointermove', move);
      const stop = () => node.removeEventListener('pointermove', move);
      node.addEventListener('pointerup', stop, { once: true }); node.addEventListener('pointercancel', stop, { once: true });
    });
    dnd.target(node, () => (isPath(tab.loc) || tab.loc === 'trash:' ? tab.loc : null), app, { hover: () => app.activate(tab) });
    return node;
  }
  menu(tab, e) {
    const { app } = this, i = app.tabs.indexOf(tab), many = app.tabs.length > 1;
    const close = (list) => list.forEach((t) => app.closeTab(t));
    showMenu([
      { label: 'New tab', key: 'Ctrl+T', icon: 'tab_add', run: () => app.run('newTab') },
      { label: 'Duplicate tab', run: () => app.openTab(tab.loc) }, { label: 'Move to new window', icon: 'window_new', disabled: !many, run: () => { api.newWindow([tab.loc]); app.closeTab(tab); } },
      { label: 'Reopen closed tab', key: 'Ctrl+Shift+T', disabled: !app.closed.length, run: () => app.reopenTab() }, '-',
      { label: 'Close tab', key: 'Ctrl+W', icon: 'dismiss', run: () => app.closeTab(tab) },
      { label: 'Close other tabs', disabled: !many, run: () => close(app.tabs.filter((t) => t !== tab)) }, { label: 'Close tabs to the right', disabled: i === app.tabs.length - 1, run: () => close(app.tabs.slice(i + 1)) },
    ], { x: e.clientX, y: e.clientY });
  }
}

const NAMES = { home: 'home:', gallery: 'gallery:', 'this mac': 'mac:', 'this pc': 'mac:', trash: 'trash:', 'recycle bin': 'trash:' };

export class NavBar {
  constructor(app) {
    this.app = app;
    const tool = (id, name, label, key) => h('button', { class: 'tool', title: `${label} (${key})`, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: () => app.run(id) }, icon(name));
    this.back = tool('back', 'arrow_left', 'Back', 'Alt+Left');
    this.forward = tool('forward', 'arrow_right', 'Forward', 'Alt+Right');
    this.upButton = tool('up', 'arrow_up', 'Up', 'Alt+Up');
    this.back.addEventListener('contextmenu', (e) => { e.preventDefault(); this.historyMenu('back', this.back); });
    this.forward.addEventListener('contextmenu', (e) => { e.preventDefault(); this.historyMenu('forward', this.forward); });
    this.address = h('div', { id: 'address' });
    this.address.addEventListener('mousedown', (e) => { if (!e.target.closest('button, input, #suggest') && e.button === 0) { e.preventDefault(); this.edit(); } });
    this.address.addEventListener('contextmenu', (e) => {
      if (e.target.closest('input')) return;
      e.preventDefault();
      showMenu([
        { label: 'Copy address', icon: 'copy', disabled: !isPath(app.tab.loc), run: () => { api.copyText(app.tab.loc); toast('Path copied'); } },
        { label: 'Edit address', icon: 'rename', key: 'Ctrl+L', run: () => this.edit() },
      ], { x: e.clientX, y: e.clientY });
    });
    this.input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': 'Search' });
    this.clear = h('button', { class: 'twist', 'aria-label': 'Clear search', title: 'Clear search (Esc)', hidden: true, onclick: () => { app.clearSearch(); app.view.el.focus(); } }, icon('dismiss', 12));
    const soon = debounce(() => app.search(this.input.value), 300);
    this.input.addEventListener('input', () => { this.clear.hidden = !this.input.value; soon(); });
    this.input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { soon.cancel(); app.search(this.input.value); } else if (e.key === 'Escape') { soon.cancel(); app.clearSearch(); app.view.el.focus(); } else if (e.key === 'ArrowDown') { app.view.el.focus(); app.view.moveFocus('Home', {}); } else return;
      e.preventDefault(); e.stopPropagation();
    });
    this.searchSoon = soon;
    this.searchBox = h('div', { id: 'search' }, icon('search', 16), this.input, this.clear);
    $('navbar').append(this.back, this.forward, this.upButton, tool('refresh', 'arrow_clockwise', 'Refresh', 'F5'), this.address, this.searchBox);
    new ResizeObserver(() => { if (app.tab && !this.editing) this.crumbs(); }).observe(this.address);
  }

  draw() {
    const { app } = this, { tab } = app;
    if (!tab) return;
    this.back.disabled = !tab.back.length; this.forward.disabled = !tab.forward.length; this.upButton.disabled = tab.loc === 'home:';
    this.stopEditing(false);
    this.crumbs();
    this.searchSoon.cancel();
    this.input.value = tab.search?.text || '';
    this.clear.hidden = !this.input.value;
    this.input.placeholder = `Search ${app.title(tab.loc)}`;
    this.busy(tab.busy);
  }
  busy(on) { this.address.classList.toggle('busy', !!on); }
  clearSearch() { this.searchSoon.cancel(); this.input.value = ''; this.clear.hidden = true; }
  focusSearch() { this.input.focus(); this.input.select(); }

  historyMenu(which, anchor) {
    const { app } = this, list = [...app.tab[which]].reverse().slice(0, 15), other = which === 'back' ? 'forward' : 'back';
    if (list.length) showMenu(list.map((s, i) => ({ label: s.search ? `“${s.search}” in ${app.title(s.loc)}` : app.title(s.loc), img: app.iconOf(s.loc), run: () => { for (let k = 0; k < i; k++) app.tab[other].push(k ? app.tab[which].pop() : app.snapshot(app.tab)), k || app.tab[which].pop(); app.jump(which, other); } })), { anchor });
  }

  /* ---------- the path as buttons ---------- */

  crumbs() {
    const { app } = this, trail = app.trail(app.tab.loc), last = trail.at(-1);
    const box = h('div', { class: 'crumbs' });
    const crumb = (loc) => {
      const el = h('button', { class: 'crumb', tabindex: '-1', title: isPath(loc) ? app.pretty(loc) : null, onclick: () => app.go(loc), oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); showMenu([{ label: 'Open in new tab', icon: 'tab_add', run: () => app.openTab(loc) }, { label: 'Copy address', icon: 'copy', disabled: !isPath(loc), run: () => api.copyText(loc) }], { x: e.clientX, y: e.clientY }); } }, loc === trail[0] ? h('img', { src: app.iconOf(last), alt: '', draggable: false }) : null, app.title(loc));
      el.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); app.openTab(loc, { background: true }); } });
      dnd.target(el, () => loc, app);
      return el;
    };
    const more = (loc) => {
      const el = h('button', { class: 'crumb-more', tabindex: '-1', 'aria-label': `Folders in ${app.title(loc)}`, onclick: async () => {
        if (el.hasAttribute('aria-expanded')) return closeMenus();
        const list = loc === 'mac:' ? [app.folders.home, ...app.drives.map((d) => d.path)].map((p) => ({ path: p, name: app.title(p) })) : await api.folders(loc, { hidden: app.settings.showHidden }).catch(() => []);
        showMenu(list.map((d) => ({ label: d.name, img: app.iconOf(d.path), run: () => app.go(d.path) })), { anchor: el });
      } }, icon('chevron_right', 12));
      return el;
    };
    const parts = trail.map((loc) => [crumb(loc), loc.includes(':') && loc !== 'mac:' ? null : more(loc)].filter(Boolean));
    box.append(...parts.flat());
    this.address.replaceChildren(box);
    // Too long for the bar: hide the outer folders behind one button.
    const hidden = [];
    while (box.scrollWidth > box.clientWidth && parts.length > 1) { const part = parts.shift(); hidden.unshift(trail[hidden.length]); part.forEach((el) => el.remove());
      if (hidden.length === 1) {
        const el = h('button', { class: 'crumb-more', 'aria-label': 'Outer folders', tabindex: '-1', onclick: () => showMenu(hidden.map((loc) => ({ label: app.title(loc), img: app.iconOf(loc), run: () => app.go(loc) })), { anchor: el }) }, icon('more_horizontal', 16));
        box.prepend(h('span', { class: 'crumb' }, h('img', { src: app.iconOf(last), alt: '' })), el);
      } }
  }

  /* ---------- typing a path ---------- */

  edit() {
    const { app } = this;
    if (this.editing) { this.editing.select(); return; }
    const input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': 'Address', value: isPath(app.tab.loc) ? app.tab.loc : app.title(app.tab.loc) });
    let options = [], at = -1, typed = input.value;
    const list = h('div', { id: 'suggest', hidden: true });
    this.editing = input;
    this.address.classList.add('editing');
    this.address.replaceChildren(input, list);
    const draw = () => {
      list.hidden = !options.length;
      list.replaceChildren(...options.map((d, i) => h('button', { class: i === at ? 'on' : '', tabindex: '-1', onmousedown: (e) => { e.preventDefault(); this.accept(d.path); } }, h('img', { src: folderIcon(app.knownByPath[d.path]), alt: '', width: 16, height: 16 }), app.pretty(d.path))));
    };
    const look = debounce(async () => {
      const text = input.value, cut = text.lastIndexOf('/');
      if (cut < 0) { options = []; at = -1; draw(); return; }
      const dir = await api.resolve(text.slice(0, cut) || '/', app.tab.loc).catch(() => null);
      const found = dir?.isDir ? await api.folders(dir.path, { hidden: app.settings.showHidden || text[cut + 1] === '.' }).catch(() => []) : [];
      if (this.editing !== input || input.value !== text) return;
      const part = text.slice(cut + 1).toLowerCase();
      options = found.filter((d) => d.name.toLowerCase().startsWith(part)).slice(0, 8); at = -1; draw();
    }, 80);
    input.addEventListener('input', () => { typed = input.value; look(); });
    input.addEventListener('blur', () => { if (document.hasFocus()) this.stopEditing(); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') this.accept(input.value);
      else if (e.key === 'Escape') { this.stopEditing(); app.view.el.focus(); } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
        const n = options.length + 1;
        at = ((at + 1 + (e.key === 'ArrowDown' ? 1 : -1) + n) % n) - 1;
        input.value = at < 0 ? typed : options[at].path; draw();
      } else if (e.key === 'Tab' && options.length) { input.value = `${options[Math.max(0, at)].path}/`; typed = input.value; look(); } else return;
      e.preventDefault(); e.stopPropagation();
    });
    input.focus(); input.select();
  }
  stopEditing(redraw = true) {
    if (!this.editing) return;
    this.editing = null;
    this.address.classList.remove('editing');
    if (redraw) this.crumbs();
  }
  async accept(text) {
    const { app } = this, place = NAMES[text.trim().toLowerCase()];
    if (!text.trim()) return this.stopEditing();
    if (place) { this.stopEditing(); app.go(place); app.view.el.focus(); return; }
    const e = await api.resolve(text, app.tab.loc).catch(() => null);
    if (!e) { toast(`Exploraá can’t find “${text.trim()}”. Check the spelling and try again.`); return; }
    this.stopEditing();
    if (e.isDir) app.go(e.path); else app.go(dirname(e.path), { select: [e.path] });
    app.view.el.focus();
  }
}

export class StatusBar {
  constructor(app) {
    this.app = app;
    this.count = h('span'); this.chosen = h('span'); this.space = h('span');
    const mode = (id, name, label) => h('button', { title: label, 'aria-label': label, onclick: () => app.setView({ mode: id }) }, icon(name, 16));
    this.details = mode('details', 'text_bullet_list', 'Details'); this.large = mode('l', 'grid', 'Large icons');
    $('statusbar').append(this.count, this.chosen, h('div', { class: 'bar-gap' }), this.space, this.details, this.large);
  }
  update() {
    const { app } = this, { tab } = app;
    if (!tab) return;
    this.details.hidden = this.large.hidden = !!app.page;
    if (app.page) { this.count.textContent = this.chosen.textContent = this.space.textContent = ''; return; }
    const sel = app.selection();
    this.count.textContent = fmtCount(tab.items.length);
    const known = sel.map((e) => (e.isDir ? app.sizes.get(e.path) : e.size));
    const total = known.reduce((a, b) => a + (b || 0), 0);
    this.chosen.textContent = sel.length ? `${fmtCount(sel.length)} selected${known.every((s) => s !== undefined && s !== null) ? `  ${fmtSize(total)}` : ''}` : '';
    this.chosen.title = sel.length && total ? fmtBytes(total) : '';
    const drive = isPath(tab.loc) ? app.drives.filter((d) => d.path === '/' || tab.loc === d.path || tab.loc.startsWith(`${d.path}/`)).sort((a, b) => b.path.length - a.path.length)[0] : null;
    this.space.textContent = drive ? `${fmtSize(drive.free)} free` : '';
    this.details.setAttribute('aria-pressed', tab.view.mode === 'details'); this.large.setAttribute('aria-pressed', tab.view.mode === 'l');
  }
}
