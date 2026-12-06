import { installTheme, loadSatoshi } from './interface.mjs';

const workspace = document.documentElement.dataset.page === 'workspace';
const current = document.querySelector('.site-nav a[href="' + (workspace ? '/workspace' : '/') + '"]');
current.setAttribute('aria-current', 'page');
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

if (workspace) {
  document.title = 'Area di lavoro · ClearCode';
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

  await Promise.allSettled([loadScript('/typescript.js'), loadScript('/svelte.js')]);
  await import('./app.mjs');
} else {
  try { await loadScript('/vendor/gsap.min.js'); } catch {}
  await import('./landing.mjs');
}
