import { t } from '../i18n.mjs';
import { $, button, el } from './dom.mjs';
import { matchesShortcut, updateFullscreenShortcut } from './shortcuts.mjs';

export function installGraphFullscreen({ getOperations, follow, openSettings, onExit }) {
  const workspace = $('.workspace');
  const canvas = $('#graph');
  const stage = canvas.parentElement;
  const toggle = $('#graph-fullscreen');
  const controls = $('.immersive-controls');
  const operations = $('#immersive-operations');
  const list = $('#immersive-operation-list');
  const followButton = $('#immersive-follow');
  const inspector = $('#inspector');
  const edges = $('#edge-browser');
  const sidebar = $('#workspace-sidebar');
  const explore = $('#immersive-explore');
  const route = $('#immersive-operation-toggle');
  let selected;
  let active = false;
  let busy = false;
  let normalBounds;
  let transition = [];

  function animate(expanding) {
    for (const motion of transition) motion.cancel();
    if (!normalBounds || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    const full = stage.getBoundingClientRect();
    const top = Math.max(0, normalBounds.top - full.top);
    const left = Math.max(0, normalBounds.left - full.left);
    const bottom = Math.max(0, full.bottom - normalBounds.bottom);
    const right = Math.max(0, full.right - normalBounds.right);
    const settings = { duration: expanding ? 360 : 300, easing: 'cubic-bezier(.22, 1, .34, 1)', direction: expanding ? 'normal' : 'reverse', fill: 'both' };
    transition = [
      stage.animate([
        { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 9px)` },
        { clipPath: 'inset(0 round 0)' },
      ], settings),
      canvas.animate([
        { translate: `${(left - right) / 2}px ${(top - bottom) / 2}px` },
        { translate: '0px 0px' },
      ], settings),
    ];
    return Promise.allSettled(transition.map(motion => motion.finished));
  }

  function show(trigger, visible) {
    trigger.setAttribute('aria-expanded', String(visible));
    if (trigger === explore) sidebar.toggleAttribute('data-floating-open', visible);
    else operations.hidden = !visible;
  }

  function refresh(reset = false) {
    if (reset) selected = undefined;
    if (!active) return;
    const items = getOperations();
    followButton.disabled = !selected;
    followButton.textContent = selected ? t('Segui') + ' ' + selected.title : t('Segui il percorso');
    const rows = items.map(item => {
      const option = button(item.title, () => {
        selected = item;
        refresh();
        list.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      });
      option.setAttribute('aria-pressed', String(item === selected));
      return option;
    });
    list.replaceChildren(...(rows.length ? rows : [el('p', t('Nessun flusso individuato'), 'muted')]));
  }

  function setActive(value) {
    if (active === value) return;
    active = value;
    toggle.setAttribute('aria-pressed', String(active));
    toggle.querySelector('use').setAttribute('href', active ? '#icon-contract' : '#icon-expand');
    updateFullscreenShortcut(toggle);
    workspace.classList.toggle('graph-immersive', active);
    controls.hidden = !active;
    show(explore, false);
    show(route, false);
    if (active) {
      $('#immersive-inspector').append(inspector);
      sidebar.append(edges);
      refresh(true);
    } else {
      workspace.append(inspector);
      $('.map-bottom').append(edges);
      onExit();
    }
    (active ? canvas : toggle).focus({ preventScroll: true });
  }

  async function exit() {
    if (!active || busy) return;
    busy = true;
    show(explore, false);
    show(route, false);
    controls.hidden = true;
    await animate(false);
    if (document.fullscreenElement === workspace) await document.exitFullscreen();
    setActive(false);
    for (const motion of transition) motion.cancel();
    busy = false;
  }

  async function expand() {
    if (active || busy) return;
    busy = true;
    normalBounds = stage.getBoundingClientRect();
    try { await workspace.requestFullscreen(); } catch {}
    setActive(true);
    await animate(true);
    for (const motion of transition) motion.cancel();
    busy = false;
  }
  toggle.addEventListener('click', () => active ? exit() : expand());
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && active && !busy) setActive(false);
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || !matchesShortcut(event, active ? 'exitFullscreen' : 'fullscreen') ||
      $('dialog[open], :popover-open, select:open') || event.target.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    if (active) exit();
    else expand();
  });
  for (const trigger of [explore, route]) {
    trigger.addEventListener('click', () => show(trigger, trigger.getAttribute('aria-expanded') === 'false'));
  }
  $('#immersive-settings').addEventListener('click', openSettings);
  followButton.addEventListener('click', () => { if (selected) follow(selected); });

  return { refresh, exit, active: () => active, hideOperations: () => show(route, false),
    showDetails: () => { if (active) show(route, true); } };
}
