import { installTheme, loadSatoshi } from './interface.mjs';
import { installLanguage, t } from '../i18n.mjs';

installLanguage();
const workspace = document.documentElement.dataset.page === 'workspace';
const current = document.querySelector('.site-nav a[href="' + (workspace ? '/workspace' : '/') + '"]');
current?.setAttribute('aria-current', 'page');
installTheme();

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

function installDesktopToolbar(header) {
  const brand = header.querySelector('.brand');
  brand.removeAttribute('href');
  brand.removeAttribute('aria-label');
  const controls = header.querySelector('.actions');
  const language = controls.querySelector('#language');
  const search = controls.querySelector('#command-trigger');
  const theme = controls.querySelector('#theme-toggle');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const travel = 64;
  let previousOffset = Math.max(0, scrollY);
  let distance = 0;

  const measure = () => {
    const right = theme.offsetLeft + theme.offsetWidth;
    language.style.setProperty('--merge-x', `${right - language.offsetLeft - language.offsetWidth}px`);
    search.style.setProperty('--merge-x', `${right - search.offsetLeft - search.offsetWidth}px`);
  };
  const measureControls = new ResizeObserver(measure);
  for (const control of [controls, language, search, theme]) measureControls.observe(control);
  measure();

  function render() {
    const progress = distance / travel;
    header.style.setProperty('--toolbar-collapse', reducedMotion.matches ? Number(progress >= .65) : progress);
    const merged = progress >= .65;
    if (merged && (document.activeElement === language || document.activeElement === theme)) {
      search.focus({ preventScroll: true });
    }
    language.inert = merged;
    theme.inert = merged;
  }

  addEventListener('scroll', () => {
    const offset = Math.max(0, scrollY);
    distance = Math.min(travel, offset, Math.max(0, distance + offset - previousOffset));
    previousOffset = offset;
    render();
  }, { passive: true });
  reducedMotion.addEventListener('change', render);
}

if (workspace) {
  document.title = t('Area di lavoro') + ' · ClearCode';
  if (document.documentElement.dataset.view === 'satoshi') loadSatoshi();
  const projectMenu = document.querySelector('#project-sources');
  let projectOpener;
  function positionProjectMenu() {
    const { bottom, left, top } = projectOpener.getBoundingClientRect();
    const menuWidth = Math.min(224, innerWidth - 32);
    const x = Math.max(12, Math.min(left, innerWidth - menuWidth - 12));
    const height = projectMenu.offsetHeight || 150;
    const y = bottom + height + 18 <= innerHeight ? bottom + 6 : Math.max(12, top - height - 6);
    projectMenu.style.setProperty('--project-menu-x', x + 'px');
    projectMenu.style.setProperty('--project-menu-y', y + 'px');
  }
  for (const opener of document.querySelectorAll('[popovertarget=project-sources]')) {
    opener.addEventListener('click', () => {
      projectOpener = opener;
      positionProjectMenu();
    });
  }
  for (const event of ['scroll', 'resize']) {
    window.addEventListener(event, () => {
      if (projectOpener && projectMenu.matches(':popover-open')) positionProjectMenu();
    }, { passive: true });
  }

  const root = document.documentElement;
  const desktop = root.hasAttribute('data-desktop');
  const splash = document.querySelector('#startup-screen');
  const shell = document.querySelector('main');
  const header = document.querySelector('.top');
  if (desktop) {
    installDesktopToolbar(header);
    shell.inert = true;
    header.inert = true;
  }
  try {
    await Promise.allSettled([loadScript('/typescript.js'), loadScript('/svelte.js')]);
    if (desktop) root.dataset.startup = 'skeleton';
    await import('./app.mjs');
  } catch (error) {
    if (!desktop) throw error;
    console.error(error);
    document.querySelector('#graph-skeleton').hidden = true;
    document.querySelector('#status').textContent = t('Impossibile avviare ClearCode. Chiudi e riapri l’app.');
  } finally {
    if (desktop) {
      delete root.dataset.startup;
      shell.inert = false;
      header.inert = false;
      splash.hidden = true;
    }
  }
} else {
  try { await loadScript('/vendor/gsap.min.js'); } catch {}
  await import('./landing.mjs');
}
