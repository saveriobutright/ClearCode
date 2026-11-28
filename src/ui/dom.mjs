export const $ = selector => document.querySelector(selector);

export function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function button(label, action) {
  const element = el('button', label);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}

export function flow(labels) {
  const diagram = el('div', undefined, 'flow');
  labels.forEach((label, index) => {
    if (index) diagram.append(document.createTextNode('→'));
    diagram.append(el('span', label));
  });
  return diagram;
}
