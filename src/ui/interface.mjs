const $ = selector => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const themePreference = 'codice-in-chiaro.theme';
let themeTransition, requestedTheme;

export function installDialogs() {
  for (const dialog of document.querySelectorAll('dialog:has([data-close])')) {
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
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
        if (dismiss) dialog.close();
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
  control.setAttribute('aria-label', dark ? 'Attiva tema chiaro' : 'Attiva tema scuro');
  control.title = control.getAttribute('aria-label');
}

export function installTheme() {
  reflectTheme();
  $('#theme-toggle').addEventListener('click', changeTheme);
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

export function toast(message, { undo, error = false, action = 'Annulla' } = {}) {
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
  const searchable = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('it');
  let available = [];
  let index = 0;

  function execute(command) {
    dialog.close();
    command.run();
  }
  function draw() {
    const query = searchable(filter.value.trim());
    available = getCommands().filter(item => query.split(/\s+/).every(word => searchable(item.label).includes(word))).slice(0, 12);
    index = 0;
    list.replaceChildren(...available.map((item, i) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'command-row';
      const label = document.createElement('span');
      label.textContent = item.label;
      control.append(label);
      if (item.shortcut) {
        const hint = document.createElement('kbd');
        hint.textContent = item.shortcut;
        control.append(hint);
      }
      control.addEventListener('click', () => execute(item));
      if (!i) control.classList.add('command-highlight');
      return control;
    }));
    if (!available.length) {
      const notice = document.createElement('p');
      notice.textContent = 'Nessun comando corrispondente.';
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = 'Mostra tutti i comandi';
      clear.addEventListener('click', () => { filter.value = ''; draw(); filter.focus(); });
      list.append(notice, clear);
    }
  }
  function open() {
    filter.value = '';
    draw();
    openDialog(dialog, filter);
  }
  filter.addEventListener('input', draw);
  filter.addEventListener('keydown', event => {
    if (!available.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      execute(available[index]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      list.children[index].classList.remove('command-highlight');
      index = (index + (event.key === 'ArrowDown' ? 1 : -1) + available.length) % available.length;
      list.children[index].classList.add('command-highlight');
      list.children[index].scrollIntoView({ block: 'nearest' });
    }
  });
  $('#command-trigger').addEventListener('click', open);
  document.addEventListener('keydown', event => {
    const active = $('dialog[open]');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && (!active || active === dialog)) {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && !active && !event.target.closest('input, textarea, select, [contenteditable]')) {
      const command = getCommands().find(item => item.key === event.key.toLowerCase());
      if (command) { event.preventDefault(); command.run(); }
    }
  });
}

