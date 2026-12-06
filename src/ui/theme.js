const inWorkspace = location.pathname === '/workspace' || location.hash === '#workspace';
document.documentElement.dataset.page = inWorkspace ? 'workspace' : 'home';
if (inWorkspace && location.pathname !== '/workspace') location.replace('/workspace');
try {
  document.documentElement.dataset.theme = localStorage.getItem('codice-in-chiaro.theme') === 'light' ? 'light' : 'dark';
  const view = localStorage.getItem('clearcode.font');
  if (['fraunces', 'montserrat', 'inter', 'sora', 'space-grotesk', 'inter-tight', 'satoshi'].includes(view)) {
    document.documentElement.dataset.view = view;
  }
} catch {
  document.documentElement.dataset.theme = 'dark';
}
