// Toasts, tooltips, context menus and modal dialogs.
import { h, clear, escapeHtml } from './dom.js';
import { icon } from './icons.js';
import { t } from '../core/i18n.js';
import { isTouch, isPhone } from './layout.js';

// ---- toasts ----------------------------------------------------------------
// `action`: { label, run } adds a button (e.g. to take a change back).
export function toast(message, { type = 'info', ms = 2600, action = null } = {}) {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = h(`div.toast${type !== 'info' ? '.' + type : ''}`, { text: message });
  if (action) {
    const b = h('button.toast-action', { text: action.label });
    b.addEventListener('click', () => {
      el.remove();
      action.run();
    });
    el.append(b);
  }
  root.append(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    el.style.transition = 'opacity .25s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 260);
  }, ms);
}

// ---- tooltips --------------------------------------------------------------
let tipEl = null;
let tipTimer = 0;
export function attachTooltip(el, content) {
  if (isTouch()) return; // nothing to point with
  el.addEventListener('mouseenter', () => {
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      hideTooltip();
      const c = typeof content === 'function' ? content() : content;
      tipEl = h('div.tooltip', { html: t(c) });
      document.body.append(tipEl);
      const r = el.getBoundingClientRect();
      const box = tipEl.getBoundingClientRect();
      let left = r.left - box.width - 10;
      if (left < 8) left = r.right + 10;
      let top = r.top + r.height / 2 - box.height / 2;
      if (el.dataset.tipBelow) {
        left = r.left + r.width / 2 - box.width / 2;
        top = r.bottom + 8;
      }
      tipEl.style.left = `${Math.max(8, Math.min(window.innerWidth - box.width - 8, left))}px`;
      tipEl.style.top = `${Math.max(8, Math.min(window.innerHeight - box.height - 8, top))}px`;
    }, 450);
  });
  el.addEventListener('mouseleave', hideTooltip);
  el.addEventListener('mousedown', hideTooltip);
}

export function hideTooltip() {
  clearTimeout(tipTimer);
  if (tipEl) tipEl.remove();
  tipEl = null;
}

// ---- context menus ---------------------------------------------------------
let openMenu = null;
export const menuOpen = () => !!openMenu;
export function closeMenu() {
  if (openMenu) openMenu.remove();
  openMenu = null;
  document.removeEventListener('pointerdown', menuAway, true);
  window.removeEventListener('keydown', menuKey, true);
}

function menuAway(e) {
  if (!openMenu?.contains(e.target)) closeMenu();
}

// Esc closes the menu and nothing else (not the dialog or tool under it).
function menuKey(e) {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  closeMenu();
}

// items: [{ label, icon?, kbd?, action, danger?, raw? } | '-' | { custom: Element }]
// Labels are translated unless `raw` (names the user typed).
export function showMenu(x, y, items) {
  closeMenu();
  const menu = h('div.menu');
  for (const it of items) {
    if (it === '-') {
      menu.append(h('hr'));
      continue;
    }
    if (it.custom) {
      menu.append(it.custom);
      continue;
    }
    const label = it.raw ? escapeHtml(it.label) : t(it.label);
    const b = h('button', { html: `${it.icon ? icon(it.icon) : ''}<span>${label}</span>${it.kbd ? `<span class="kbd">${it.kbd}</span>` : ''}` });
    if (it.danger) b.style.color = 'var(--danger)';
    b.addEventListener('click', () => {
      closeMenu();
      it.action();
    });
    menu.append(b);
  }
  document.getElementById('menu-root').append(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, window.innerWidth - r.width - 8)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - r.height - 8)}px`;
  openMenu = menu;
  window.addEventListener('keydown', menuKey, true);
  setTimeout(() => {
    if (openMenu === menu) document.addEventListener('pointerdown', menuAway, true);
  });
  return menu;
}

// ---- modals ------------------------------------------------------------------
// bind(close) receives a function that closes the dialog with a value.
export function modal({ title, body, buttons = [{ label: 'Close', primary: true }], width, onClose, bind, className }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const foot = h('div.modal-foot');
    const close = (value) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      onClose?.(value);
      resolve(value);
    };
    for (const b of buttons) {
      const btn = h(`button.btn${b.primary ? '.primary' : ''}${b.danger ? '.danger' : ''}`, { text: b.label });
      btn.addEventListener('click', () => close(b.value ?? b.label));
      foot.append(btn);
    }
    const m = h('div.modal', h('div.modal-head', { text: title }), h('div.modal-body', body), foot);
    if (className) m.classList.add(className);
    if (!buttons.length) foot.hidden = true;
    if (width) m.style.width = `min(${width}px, calc(100vw - 40px))`;
    bind?.(close);
    const backdrop = h('div.modal-backdrop', m);
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) close(null);
    });
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(null);
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) {
        const primary = buttons.find((b) => b.primary);
        if (primary) {
          e.preventDefault();
          e.stopPropagation();
          close(primary.value ?? primary.label);
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    root.append(backdrop);
    // (Touch: the keyboard would cover the dialog. Only when there is
    // nothing else to do than type.)
    const fields = m.querySelectorAll('input, select, textarea');
    if (!isTouch() || (fields.length === 1 && fields[0].matches('[type=text], [type=email]'))) setTimeout(() => m.querySelector('input, select')?.focus(), 30);
  });
}

export async function confirmDialog(title, message, { ok = 'OK', danger = false } = {}) {
  const v = await modal({
    title,
    body: h('div', { text: message }),
    buttons: [
      { label: 'Cancel', value: false },
      { label: ok, value: true, primary: true, danger },
    ],
  });
  return v === true;
}

export { clear };
