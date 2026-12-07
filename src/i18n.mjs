import { english } from './english.mjs';

export const languageKey = 'clearcode.language';
export const language = (() => {
  try { return globalThis.localStorage?.getItem(languageKey) === 'en' ? 'en' : 'it'; }
  catch { return 'it'; }
})();
export const isEnglish = language === 'en';

export function t(value) {
  return isEnglish && typeof value === 'string' ? english.get(value.replaceAll('’', "'")) ?? value : value;
}

export function installLanguage() {
  document.documentElement.lang = language;
  const control = document.querySelector('#language');
  control.value = language;
  control.addEventListener('change', () => {
    try { localStorage.setItem(languageKey, control.value); }
    catch { control.value = language; return; }
    location.reload();
  });
  if (!isEnglish) return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    node.data = node.data.replace(/\S(?:[\s\S]*\S)?/, t);
  }
  for (const element of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
    for (const attr of ['aria-label', 'title', 'placeholder']) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, t(element.getAttribute(attr)));
    }
  }
}
