try {
  document.documentElement.dataset.theme = localStorage.getItem('codice-in-chiaro.theme') === 'dark' ? 'dark' : 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}
