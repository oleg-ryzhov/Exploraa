// Menus, dialogs and short messages.
import { h, icon } from './dom.js';

let openMenus = [];
export const menuOpen = () => openMenus.length > 0;
export function closeMenus(from = 0) {
  for (const m of openMenus.splice(from)) { m.anchor?.removeAttribute('aria-expanded'); m.el.remove(); m.onclose?.(); }
}

/**
 * Items: {label, icon, img, key, run, disabled, checked, danger, sub}, '-' for a line,
 * or {row: [items]} for a strip of icon buttons at the top.
 */
export function showMenu(items, { x, y, anchor, align = 'left', depth = 0, focus = false, parentItem } = {}) {
  closeMenus(depth);
  const previous = depth === 0 ? document.activeElement : null;
  const list = items.filter(Boolean).filter((it, i, a) => it !== '-' || (i > 0 && a[i - 1] !== '-' && i < a.length - 1));
  const fire = (it) => { closeMenus(); previous?.focus?.({ preventScroll: true }); it.run?.(); };
  const openSub = async (it, el, focusFirst) => {
    if (it.disabled) return;
    const sub = typeof it.sub === 'function' ? await it.sub() : it.sub;
    if (!el.isConnected || (!focusFirst && !el.matches(':hover'))) return;
    const r = el.getBoundingClientRect();
    showMenu(sub, { x: r.right - 4, y: r.top - 5, depth: depth + 1, focus: focusFirst, parentItem: el });
  };
  let timer;
  const el = h('div', { class: 'menu', role: 'menu', tabindex: '-1' }, list.map((it) => {
    if (it === '-') return h('div', { class: 'menu-sep', role: 'separator' });
    if (it.row) {
      return h('div', { class: 'menu-row' }, it.row.map((b) => h('button', {
        class: 'menu-icon', role: 'menuitem', title: b.key ? `${b.label} (${b.key})` : b.label, 'aria-label': b.label, disabled: !!b.disabled, onclick: () => fire(b),
      }, icon(b.icon), h('span', {}, b.short || b.label))));
    }
    const node = h('button', {
      class: `menu-item${it.danger ? ' danger' : ''}`, role: it.checked === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': it.checked === undefined ? undefined : String(!!it.checked),
      'aria-haspopup': it.sub ? 'menu' : undefined, disabled: !!it.disabled,
      onclick: () => (it.sub ? openSub(it, node, true) : fire(it)),
      onmouseenter: () => { clearTimeout(timer); node.focus({ preventScroll: true }); timer = setTimeout(() => (it.sub ? openSub(it, node) : closeMenus(depth + 1)), 160); },
      onmouseleave: () => clearTimeout(timer),
    },
    h('span', { class: 'menu-lead' }, it.checked ? icon('checkmark', 16) : it.img ? h('img', { src: it.img, alt: '', width: 16, height: 16 }) : it.icon ? icon(it.icon, 16) : null),
    h('span', { class: 'menu-label' }, it.label),
    it.key ? h('span', { class: 'menu-key' }, it.key) : null,
    it.sub ? icon('chevron_right', 12) : null);
    if (it.sub) node.openSub = () => openSub(it, node, true);
    return node;
  }));
  if (!list.length) el.append(h('div', { class: 'menu-empty' }, 'Empty'));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('keydown', (e) => {
    const nodes = [...el.querySelectorAll('button:not(:disabled)')];
    const i = nodes.indexOf(document.activeElement);
    const go = (n) => nodes[(n + nodes.length) % nodes.length]?.focus();
    const inRow = document.activeElement?.classList.contains('menu-icon');
    const keys = {
      ArrowDown: () => (inRow ? el.querySelector('.menu-item:not(:disabled)')?.focus() : go(i + 1)), ArrowUp: () => go(i < 0 ? -1 : i - 1), Home: () => go(0), End: () => go(-1), Tab: () => go(i + (e.shiftKey ? -1 : 1)),
      ArrowRight: () => (inRow ? go(i + 1) : document.activeElement.openSub?.()),
      ArrowLeft: () => { if (inRow) go(i - 1); else if (depth) { closeMenus(depth); parentItem?.focus(); } },
      Escape: () => { closeMenus(depth); if (depth) parentItem?.focus(); else previous?.focus?.({ preventScroll: true }); },
    };
    if (keys[e.key]) keys[e.key]();
    else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey) {
      const match = [...nodes.slice(i + 1), ...nodes.slice(0, i + 1)].find((n) => n.innerText.trim().toLowerCase().startsWith(e.key.toLowerCase()));
      match?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
  });
  document.body.append(el);
  const box = anchor?.getBoundingClientRect();
  if (box) { x = align === 'right' ? box.right - el.offsetWidth : box.left; y = box.bottom + 4; anchor.setAttribute('aria-expanded', 'true'); }
  if (x + el.offsetWidth > innerWidth - 6) x = parentItem ? parentItem.getBoundingClientRect().left - el.offsetWidth + 4 : innerWidth - el.offsetWidth - 6;
  if (y + el.offsetHeight > innerHeight - 6) y = Math.max(6, innerHeight - el.offsetHeight - 6);
  Object.assign(el.style, { left: `${Math.max(6, x)}px`, top: `${y}px` });
  openMenus.push({ el, anchor });
  if (focus) el.querySelector('button:not(:disabled)')?.focus(); else if (!depth) el.focus({ preventScroll: true });
}

addEventListener('pointerdown', (e) => { if (openMenus.length && !e.target.closest('.menu') && !e.target.closest('[aria-expanded]')) closeMenus(); }, true);
addEventListener('blur', () => closeMenus());
addEventListener('resize', () => closeMenus());

/** Opens a dialog and resolves with the value given to `close`, or null when dismissed. */
export function modal(build, { width = 440, title } = {}) {
  closeMenus();
  const previous = document.activeElement;
  return new Promise((resolve) => {
    let result = null;
    const dlg = h('dialog', { class: 'dialog', style: { width: `${width}px` }, 'aria-label': title });
    const close = (v = null) => { result = v; dlg.close(); };
    dlg.addEventListener('close', () => { dlg.remove(); previous?.focus?.({ preventScroll: true }); resolve(result); });
    dlg.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    if (title) dlg.append(h('header', { class: 'dialog-head' }, h('h2', {}, title), h('button', { class: 'tool', 'aria-label': 'Close', onclick: () => close() }, icon('dismiss', 16))));
    dlg.append(...[build(close, dlg)].flat());
    document.body.append(dlg);
    dlg.showModal();
    (dlg.querySelector('[autofocus]') || dlg.querySelector('footer button'))?.focus();
  });
}

export const buttons = (close, list) => h('footer', { class: 'dialog-foot' }, list.map((b) => h('button', {
  class: `btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}`, autofocus: !!b.focus, type: b.submit ? 'submit' : 'button', onclick: b.submit ? undefined : () => close(b.value),
}, b.label)));

export const confirmBox = (title, text, ok, danger = false) => modal((close) => [
  h('div', { class: 'dialog-body' }, h('p', {}, text)),
  buttons(close, [{ label: ok, value: true, primary: !danger, danger, focus: true }, { label: 'Cancel', value: false }]),
], { title });

export const alertBox = (title, text, extra = []) => modal((close) => [
  h('div', { class: 'dialog-body' }, h('p', {}, text)),
  buttons(close, [...extra, { label: 'OK', value: null, primary: true, focus: true }]),
], { title });

let toastTimer;
export function toast(text, action) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, text), action ? h('button', { class: 'link', onclick: () => { el.remove(); action.run(); } }, action.label) : null);
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), action ? 7000 : 4000);
}
