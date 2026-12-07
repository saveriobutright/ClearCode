import { t } from '../i18n.mjs';
import { matchesShortcut, shortcutLabel } from './shortcuts.mjs';
const $ = selector => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const themePreference = 'codice-in-chiaro.theme';
let themeTransition, requestedTheme;

export function installDialogs() {
  for (const dialog of document.querySelectorAll('dialog:has([data-close])')) {
    const dismiss = () => dialog.requestClose();
    dialog.querySelector('[data-close]').addEventListener('click', dismiss);
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
    });
    const grip = dialog.querySelector('.sheet-grip');
    const header = dialog.querySelector('.dialog-heading');
    for (const handle of [grip, header]) {
      let gesture;
      handle.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch' || event.target.closest('button')) return;
        gesture = { id: event.pointerId, y: event.clientY };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', event => {
        if (event.pointerId !== gesture?.id || reducedMotion.matches) return;
        const distance = Math.max(0, event.clientY - gesture.y);
        dialog.style.setProperty('--sheet-drag', Math.min(230, distance * .84) + 'px');
        dialog.classList.add('dragging');
      });
      function finish(event) {
        if (event.pointerId !== gesture?.id) return;
        const dismiss = event.type === 'pointerup' && event.clientY - gesture.y > 80;
        gesture = undefined;
        dialog.classList.remove('dragging');
        dialog.style.removeProperty('--sheet-drag');
        if (dismiss) dialog.requestClose();
      }
      handle.addEventListener('pointerup', finish);
      handle.addEventListener('pointercancel', finish);
    }
  }
}

export function openDialog(dialog, focus) {
  if (!dialog.open) dialog.showModal();
  focus.focus();
}

function reflectTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const control = $('#theme-toggle');
  control.setAttribute('aria-pressed', String(dark));
  control.setAttribute('aria-label', dark ? t('Attiva tema chiaro') : t('Attiva tema scuro'));
  control.title = control.getAttribute('aria-label');
}

export function installTheme() {
  reflectTheme();
  $('#theme-toggle').addEventListener('click', changeTheme);
}

export async function loadSatoshi() {
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = 'https://api.fontshare.com/v2/css?f%5B%5D=satoshi@400,500,700&display=swap';
  try {
    await new Promise((resolve, reject) => {
      stylesheet.onload = resolve;
      stylesheet.onerror = reject;
      document.head.append(stylesheet);
    });
    if ((await document.fonts.load('400 16px Satoshi')).length) return true;
  } catch {}
  stylesheet.remove();
  return false;
}

export function changeTheme() {
  const theme = (requestedTheme ?? document.documentElement.dataset.theme) === 'dark' ? 'light' : 'dark';
  requestedTheme = theme;
  themeTransition?.skipTransition();
  const apply = () => {
    if (requestedTheme !== theme) return;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(themePreference, theme); } catch {}
    reflectTheme();
  };
  if (document.startViewTransition && !reducedMotion.matches) themeTransition = document.startViewTransition(apply);
  else apply();
}

export function toast(message, { undo, error = false, action = t('Annulla') } = {}) {
  const stack = $('#toasts');
  while (stack.children.length >= 3) stack.firstElementChild.remove();
  const item = document.createElement('li');
  item.className = error ? 'toast error' : undo ? 'toast notice' : 'toast success';
  const mark = document.createElement('span');
  mark.textContent = error ? '!' : undo ? '↶' : '✓';
  mark.className = 'toast-mark';
  mark.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.textContent = message;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'toast-close';
  dismiss.textContent = '×';
  dismiss.setAttribute('aria-label', 'Chiudi notifica');
  dismiss.addEventListener('click', () => item.remove());
  item.append(mark, text);
  if (undo) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'toast-undo';
    control.textContent = action;
    control.addEventListener('click', () => { item.remove(); undo(); });
    item.append(control);
  }
  item.append(dismiss);
  stack.append(item);
  const expire = () => {
    if (!item.isConnected) return;
    if (item.matches(':hover, :focus-within')) setTimeout(expire, 1700);
    else item.remove();
  };
  setTimeout(expire, undo ? 9000 : 5200);
}

export function installCommandMenu(getCommands) {
  const dialog = $('#commands');
  const filter = $('#command-search');
  const list = $('#command-results');
  const trigger = $('#command-trigger');
  const searchable = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('it');
  let available = [];
  let index = 0;
  let motion;
  let closing = false;

  function animate(direction) {
    const anchor = trigger.getBoundingClientRect();
    const target = dialog.getBoundingClientRect();
    const x = anchor.right - target.right;
    const y = anchor.top - target.top;
    const bottom = Math.max(0, target.height - anchor.height);
    const left = Math.max(0, target.width - anchor.width);
    return dialog.animate([
      { transform: `translate(${x}px, ${y}px)`, clipPath: `inset(0 0 ${bottom}px ${left}px round 10px)` },
      { transform: 'translate(0, 0)', clipPath: 'inset(0 round 14px)' },
    ], { direction, fill: direction === 'reverse' ? 'both' : 'none', duration: 290, easing: 'cubic-bezier(.22, 1, .34, 1)' });
  }

  async function close(run) {
    if (!dialog.open || closing) return;
    closing = true;
    if (!reducedMotion.matches) {
      dialog.classList.add('closing');
      if (motion?.playState === 'running') motion.reverse();
      else motion = animate('reverse');
      await motion.finished.catch(() => {});
    }
    dialog.close();
    motion?.cancel();
    motion = undefined;
    closing = false;
    dialog.classList.remove('closing');
    run?.();
  }
  function draw() {
    const query = searchable(filter.value.trim());
    const words = query.split(/\s+/);
    const rank = item => {
      const label = searchable(item.label);
      return label === query ? 3 : label.startsWith(query) ? 2 : label.includes(query) ? 1 : 0;
    };
    available = getCommands(query)
      .filter(item => words.every(word => searchable([item.label, item.detail, item.keywords].join(' ')).includes(word)))
      .sort((a, b) => rank(b) - rank(a)).slice(0, 12);
    index = 0;
    list.replaceChildren(...available.map((item, i) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'command-row';
      const label = document.createElement('span');
      label.textContent = item.label;
      if (item.detail) {
        const detail = document.createElement('small');
        detail.textContent = item.detail;
        label.append(detail);
      }
      control.append(label);
      if (item.key) {
        const hint = document.createElement('kbd');
        hint.textContent = shortcutLabel(item.key);
        control.append(hint);
      }
      control.addEventListener('click', () => close(item.run));
      if (!i) control.classList.add('command-highlight');
      return control;
    }));
    if (!available.length) {
      const notice = document.createElement('p');
      notice.textContent = t('Nessun risultato corrispondente.');
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = t('Mostra tutti i comandi');
      clear.addEventListener('click', () => { filter.value = ''; draw(); filter.focus(); });
      list.append(notice, clear);
    }
  }
  function open() {
    filter.value = '';
    draw();
    dialog.showModal();
    if (!reducedMotion.matches) motion = animate('normal');
    filter.focus({ preventScroll: true });
  }
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  filter.addEventListener('input', draw);
  filter.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (!available.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      close(available[index].run);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      list.children[index].classList.remove('command-highlight');
      index = (index + (event.key === 'ArrowDown' ? 1 : -1) + available.length) % available.length;
      list.children[index].classList.add('command-highlight');
      list.children[index].scrollIntoView({ block: 'nearest' });
    }
  });
  trigger.addEventListener('click', open);
  document.addEventListener('keydown', event => {
    const active = $('dialog[open]');
    if (matchesShortcut(event, 'search') && (!active || active === dialog)
      && (event.ctrlKey || event.metaKey || event.altKey || !event.target.closest('input, textarea, select, [contenteditable]'))) {
      event.preventDefault();
      if (dialog.open) close();
      else open();
    }
    if (!event.defaultPrevented && !active && !event.target.closest('input, textarea, select, [contenteditable]')) {
      const command = getCommands().find(item => item.key && matchesShortcut(event, item.key));
      if (command) { event.preventDefault(); command.run(); }
    }
  });
}

