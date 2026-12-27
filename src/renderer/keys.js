// Keyboard shortcuts. Both Ctrl (as on Windows) and Command (as on a Mac) work.
import { api } from './dom.js';
import { menuOpen } from './popup.js';

export const typing = () => {
  const el = document.activeElement;
  return !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes(el.type)));
};

/** Shortcuts that also work while a text field has the focus. */
const ANYWHERE = {
  'Mod+T': 'newTab', 'Mod+W': 'closeTab', 'Mod+N': 'newWindow', 'Mod+Shift+T': 'reopenTab', 'Mod+Shift+W': 'closeWindow', 'Alt+F4': 'closeWindow',
  'Mod+Tab': 'nextTab', 'Mod+Shift+Tab': 'previousTab', 'Mod+PageDown': 'nextTab', 'Mod+PageUp': 'previousTab',
  'Mod+L': 'address', 'Alt+D': 'address', F4: 'address', 'Mod+E': 'search', 'Mod+F': 'search', F3: 'search',
  F5: 'refresh', 'Mod+R': 'refresh', F11: 'fullscreen', F1: 'shortcuts', 'Mod+,': 'settings', 'Alt+P': 'previewPane', 'Alt+Shift+P': 'detailsPane',
};
const FILES = {
  'Mod+C': 'copy', 'Mod+Insert': 'copy', 'Mod+X': 'cut', 'Mod+V': 'paste', 'Shift+Insert': 'paste', 'Mod+A': 'selectAll', 'Mod+Z': 'undo', 'Mod+Y': 'redo', 'Mod+Shift+Z': 'redo',
  'Mod+D': 'trash', Delete: 'trash', 'Mod+Backspace': 'trash', 'Shift+Delete': 'remove', F2: 'rename', 'Mod+Shift+N': 'newFolder', 'Mod+Shift+C': 'copyPath',
  'Alt+ArrowLeft': 'back', 'Alt+ArrowRight': 'forward', 'Alt+ArrowUp': 'up', 'Mod+[': 'back', 'Mod+]': 'forward', BrowserBack: 'back', BrowserForward: 'forward',
  'Alt+Enter': 'properties', 'Mod+I': 'properties', 'Mod+Enter': 'openTab', 'Mod+Shift+.': 'toggleHidden',
};
const VIEWS = ['xl', 'l', 'm', 's', 'list', 'details', 'tiles', 'content'];
const MOVES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

export function chordOf(e) {
  let { key } = e;
  const { code } = e;
  if (/^Digit\d$/.test(code)) key = code[5];
  else if (code === 'Period') key = '.';
  else if (code === 'Comma') key = ',';
  else if (/^Key[A-Z]$/.test(code) && (key.length !== 1 || !/^[a-z]$/i.test(key))) key = code[3];
  if (key.length === 1) key = key.toUpperCase();
  return `${e.ctrlKey || e.metaKey ? 'Mod+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${key}`;
}

export function listenForKeys(app) {
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) app.editingKeys(e);
  }, true);

  addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) || document.querySelector('dialog[open]') || menuOpen()) return;
    const chord = chordOf(e), take = () => { e.preventDefault(); e.stopPropagation(); };
    const mod = e.ctrlKey || e.metaKey, { view, tab } = app;
    if (!tab) return;

    if (ANYWHERE[chord]) { take(); app.run(ANYWHERE[chord]); return; }
    const digit = /^Mod\+(Shift\+)?([1-9])$/.exec(chord);
    if (digit) {
      take();
      const n = +digit[2];
      if (digit[1]) { if (VIEWS[n - 1]) app.run(`view:${VIEWS[n - 1]}`); } else { const t = n === 9 ? app.tabs.at(-1) : app.tabs[n - 1]; if (t) app.activate(t); }
      return;
    }
    if (chord === 'F6' || chord === 'Shift+F6') { take(); cycle(app, chord === 'F6' ? 1 : -1); return; }
    if (typing()) { app.editingKeys(e); return; }

    // macOS habits: Command with up and down go to the parent folder and open the selection.
    if (e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) { take(); app.run(e.key === 'ArrowUp' ? 'up' : 'open'); return; }
    if (FILES[chord]) {
      take();
      const id = FILES[chord];
      app.run(id === 'trash' && tab.loc === 'trash:' ? 'remove' : id);
      return;
    }
    if (chord === 'Backspace') { take(); app.run(app.settings.backspace === 'trash' ? (tab.loc === 'trash:' ? 'remove' : 'trash') : 'back'); return; }

    if (app.page) { pageKeys(app, e, take); return; }
    const inFiles = view.el.contains(document.activeElement) || document.activeElement === document.body;
    if (!inFiles) return;
    if (chord === 'Escape') {
      take();
      if (tab.selected.size) app.run('selectNone');
      else if (app.clip.mode === 'cut' && app.clip.set.size) api.setClipboard('copy', []);
      else if (tab.search) app.clearSearch();
      return;
    }
    if (chord === 'Shift+F10' || e.key === 'ContextMenu') {
      take();
      const el = view.nodes.get(tab.focus), r = (tab.selected.size && el ? el : view.el).getBoundingClientRect();
      app.contextMenu(r.left + Math.min(60, r.width / 2), r.top + Math.min(24, r.height / 2));
      return;
    }
    if (chord === 'Enter') { take(); app.run('open'); return; }
    if (MOVES.has(e.key) && !e.altKey) { take(); view.moveFocus(e.key, { extend: e.shiftKey, toggle: mod }); return; }
    if (e.key === ' ') {
      take();
      if (mod) { if (tab.focus) view.pick(tab.focus, { toggle: true }); } else if (Date.now() - (view.typedAt || 0) < 900) view.typeAhead(' ');
      else if (!tab.selected.size && tab.focus) view.pick(tab.focus, {});
      else app.run('quickLook');
      return;
    }
    if (e.key.length === 1 && !mod && !e.altKey) { take(); view.typeAhead(e.key); }
  });

  // Ctrl and the wheel change the icon size, as in Windows.
  document.getElementById('content').addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || app.page) return;
    e.preventDefault();
    if (Date.now() - (app.zoomedAt || 0) < 140) return;
    const order = ['content', 'tiles', 'details', 'list', 's', 'm', 'l', 'xl'], i = order.indexOf(app.tab.view.mode) - Math.sign(e.deltaY);
    if (order[i]) { app.zoomedAt = Date.now(); app.setView({ mode: order[i] }); }
  }, { passive: false });
}

/** F6 moves between the address bar, the sidebar and the files. */
function cycle(app, by) {
  const side = document.getElementById('sidebar');
  const stops = [
    { has: (el) => !!el.closest('#navbar'), go: () => app.navBar.edit() },
    ...(side.hidden ? [] : [{ has: (el) => side.contains(el), go: () => (side.querySelector('.node.on') || side.querySelector('.node')).focus() }]),
    { has: (el) => !!el.closest('#content') || el === document.body, go: () => (app.page ? app.page.el.querySelector('button')?.focus() : app.view.el.focus()) },
  ];
  const at = stops.findIndex((s) => s.has(document.activeElement || document.body));
  stops[(at + by + stops.length) % stops.length].go();
}

/** Arrow keys on Home and This Mac move between the buttons, by position. */
function pageKeys(app, e, take) {
  if (!e.key.startsWith('Arrow') || e.altKey || e.ctrlKey || e.metaKey || document.activeElement?.closest('#sidebar')) return;
  take();
  const list = [...app.page.el.querySelectorAll('.card, .recent')], now = document.activeElement;
  if (!list.length) return;
  if (!list.includes(now)) { list[0].focus(); return; }
  const a = now.getBoundingClientRect(), flat = e.key === 'ArrowLeft' || e.key === 'ArrowRight', sign = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
  let best = null, score = Infinity;
  for (const el of list) {
    const b = el.getBoundingClientRect();
    const ahead = sign * (flat ? b.left - a.left : b.top - a.top), aside = Math.abs(flat ? b.top - a.top : b.left - a.left);
    if (ahead > 4 && (!flat || aside < 4) && ahead * 10 + aside < score) { best = el; score = ahead * 10 + aside; }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' });
}
