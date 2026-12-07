import { t } from '../i18n.mjs';
import { $, button, el } from './dom.mjs';

const defaults = {
  search: ['Ctrl+k', 'Cerca azioni'],
  github: ['Alt+g', 'Importa da GitHub'],
  folder: ['Alt+o', 'Apri cartella'],
  overview: ['Alt+ArrowLeft', 'Torna alla panoramica'],
  fullscreen: ['f', 'Grafo a schermo intero'],
  exitFullscreen: ['Escape', 'Esci dallo schermo intero'],
  center: ['Space', 'Centra il grafo'],
  reset: ['0', 'Ripristina vista'],
  zoomIn: ['+', 'Aumenta zoom'],
  zoomOut: ['-', 'Riduci zoom'],
  rotateLeft: ['ArrowLeft', 'Ruota a sinistra'],
  rotateRight: ['ArrowRight', 'Ruota a destra'],
  rotateUp: ['ArrowUp', 'Ruota verso l’alto'],
  rotateDown: ['ArrowDown', 'Ruota verso il basso'],
};
const storageKey = 'clearcode.shortcuts';
let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
let bindings = Object.fromEntries(Object.entries(defaults).map(([id, [key]]) =>
  [id, typeof saved?.[id] === 'string' ? saved[id] : key]));

function combination(event) {
  const { key } = event;
  if (['Control', 'Alt', 'Meta', 'Shift', 'Dead', 'Unidentified'].includes(key) || event.isComposing) return '';
  const modifier = (event.ctrlKey || event.metaKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') +
    (event.shiftKey && (key.length > 1 || /[a-z]/i.test(key) || key === ' ') ? 'Shift+' : '');
  return modifier + (key === ' ' ? 'Space' : key.length === 1 ? key.toLowerCase() : key);
}

export function matchesShortcut(event, id) {
  const key = combination(event);
  return key === bindings[id] || (id === 'zoomIn' && bindings[id] === '+' && key === '='
    && !Object.entries(bindings).some(([other, binding]) => other !== id && binding === '='));
}

export function shortcutLabel(id) {
  return bindings[id].replaceAll('ArrowLeft', '←').replaceAll('ArrowRight', '→')
    .replaceAll('ArrowUp', '↑').replaceAll('ArrowDown', '↓').replace('Space', t('Spazio')).replace('Escape', 'Esc')
    .replace(/(^|\+)([a-z])$/, (_, prefix, key) => prefix + key.toUpperCase());
}

export function updateFullscreenShortcut(control) {
  const id = control.getAttribute('aria-pressed') === 'true' ? 'exitFullscreen' : 'fullscreen';
  const label = t(defaults[id][1]);
  control.setAttribute('aria-label', label);
  control.setAttribute('aria-keyshortcuts', bindings[id]);
  control.title = label + ' (' + shortcutLabel(id) + ')';
}

export function installShortcutSettings() {
  const dialog = $('#shortcut-settings');
  const list = $('#shortcut-list');
  const status = $('#shortcut-status');
  let editing;

  function draw(focus) {
    list.replaceChildren(...Object.entries(defaults).map(([id, [, label]]) => {
      const row = el('div');
      const control = button(id === editing ? t('Premi i tasti…') : shortcutLabel(id), () => {
        editing = id;
        status.textContent = '';
        draw(id);
      });
      control.dataset.binding = id;
      control.setAttribute('aria-label', t(label) + ' · ' + control.textContent);
      row.append(el('span', t(label)), control);
      return row;
    }));
    if (focus) list.querySelector('[data-binding="' + focus + '"]').focus({ preventScroll: true });
  }

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(bindings)); } catch {}
    updateFullscreenShortcut($('#graph-fullscreen'));
    for (const [selector, id] of Object.entries({
      '#command-trigger': 'search',
      '#zoom-out': 'zoomOut', '#zoom-in': 'zoomIn', '#reset': 'reset',
    })) {
      const control = $(selector);
      control.setAttribute('aria-keyshortcuts', bindings[id]);
      control.title = t(defaults[id][1]) + ' (' + shortcutLabel(id) + ')';
    }
  }

  list.addEventListener('keydown', event => {
    if (!editing || !event.target.matches('[data-binding="' + editing + '"]') || event.key === 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
    const key = combination(event);
    if (!key || event.repeat) return;
    const id = editing;
    if (key !== 'Escape' || id === 'exitFullscreen') {
      if (Object.entries(bindings).some(([other, binding]) => other !== id && binding === key)) {
        status.textContent = t('Questa scorciatoia è già assegnata.');
        return;
      }
      bindings[id] = key;
      save();
    }
    editing = undefined;
    draw(id);
  });
  $('#shortcut-reset').addEventListener('click', () => {
    editing = undefined;
    bindings = Object.fromEntries(Object.entries(defaults).map(([id, [key]]) => [id, key]));
    status.textContent = '';
    save();
    draw();
  });
  save();
  return () => {
    editing = undefined;
    status.textContent = '';
    draw();
    dialog.showModal();
  };
}
