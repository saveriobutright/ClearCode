import { conceptFor } from '../analysis/teaching.mjs';
import { explanation } from './demo.mjs';
import { button, el } from './dom.mjs';
import { renderProjectExercise } from './exercise-panel.mjs';

export function renderInspector(panel, node, line, { model, operation, mode, sample, open, children, inScope, inspect, renderTrace, showGuide, ts }) {
  if (panel.dataset.path !== (node.path ?? node.name) || line) panel.scrollTop = 0;
  panel.dataset.path = node.path ?? node.name;
  panel.replaceChildren(el('p', 'Esplora', 'inspector-label'), el('h2', node === model.root && operation ? operation.title : node.label ?? node.name));
  if (sample) renderTrace(panel);
  if (node === model.root && operation) {
    panel.append(el('p', operation.lead));
    if (operation.route) panel.append(el('p', operation.route, 'muted'));
    panel.append(el('p', 'Il diagramma segue i riferimenti riconoscibili nel sorgente. Condizioni ed errori possono produrre percorsi diversi.', 'muted'));
    if (operation.evidence?.path) panel.append(button('Apri il punto di ingresso', () => open(operation.evidence, operation.evidenceLine)));
    panel.append(button('Leggi il flusso nella guida', () => showGuide()));
    return;
  }
  if (!node.path) {
    const instructions = {
      root: mode === 'general'
        ? 'Segui le frecce per vedere i collegamenti tra aree. Una freccia tratteggiata indica un import o un riferimento di tipo. Apri un concetto per vedere il codice che lo realizza.'
        : 'Le frecce piene indicano chiamate. Quelle tratteggiate indicano import o riferimenti di tipo. Apri un file per esplorare il codice.',
      area: mode === 'general'
        ? 'Apri un concetto per vedere quali file lo realizzano.'
        : 'Apri un file per vedere il codice e i collegamenti.',
      concept: 'Qui trovi i file associati a questo concetto.',
    };
    if (node.summary) panel.append(el('p', node.summary));
    panel.append(el('p', instructions[node.kind]));
    renderNodeTree(panel, node, { children, inScope, inspect, open, root: model.root });
    return;
  }
  panel.append(el('p', node.path + ' · Riga ' + (line ?? node.start), 'muted'));
  const description = explanation(node, sample) ?? (node.kind === 'file' && !sample ? conceptFor(node).summary : undefined);
  if (description) panel.append(el('p', description));
  if (node.kind === 'file' && !sample && !description) {
    const entrypoints = node.children.filter(item => item.public).map(item => item.name);
    panel.append(el('p', entrypoints.length ? 'Altro codice può usare questi elementi esportati: ' + entrypoints.join(', ') + '.'
      : 'Questo file contiene ' + node.children.length + ' elementi navigabili. Esplora i nodi e i riferimenti per vedere come viene usato.'));
  }
  renderNodeTree(panel, node, { children, inScope, inspect, open, root: model.root });
  const nodeNotes = !sample ? node.notes ?? [] : [];
  if (nodeNotes.length) {
    const section = el('section', undefined, 'lesson-notes');
    section.append(el('h3', 'Come si legge'));
    for (const note of nodeNotes) {
      const row = el('div', undefined, 'jump');
      row.append(button('Riga ' + note.line, () => open(node, note.line)), el('span', note.text));
      section.append(row);
    }
    panel.append(section);
  }
  const code = el('div', undefined, 'code');
  code.tabIndex = 0;
  code.setAttribute('aria-label', 'Codice sorgente');
  const lines = model.files.get(node.path).split(/\r\n|[\r\n]/);
  const first = Math.min(node.start, line ?? node.start);
  const last = Math.max(node.end, line ?? node.end);
  for (let number = first; number <= last; number++) {
    const row = el('div', undefined, number === line ? 'highlight' : undefined);
    const marker = el('span', String(number), 'line');
    marker.setAttribute('aria-hidden', 'true');
    row.append(marker, document.createTextNode(lines[number - 1] ?? ''));
    code.append(row);
  }
  panel.append(code);
  if (node.kind === 'file') {
    const imports = model.imports.filter(item => item.from === node);
    if (imports.length) {
      panel.append(el('h3', 'Dipendenze del file'));
      for (const item of imports) {
        const row = el('div', undefined, 'jump');
        row.append(button('Riga ' + item.line, () => open(node, item.line)));
        if (item.to) row.append(button('Apri ' + item.to.name, () => open(item.to, item.to.start)));
        else row.append(el('span', item.name + (item.name.startsWith('.') ? ' · file non indicizzato' : ' · modulo non indicizzato')));
        if (item.kind === 'type') row.append(el('span', 'Solo tipi', 'muted'));
        panel.append(row);
      }
    }
  }
  const outbound = model.calls.filter(call => call.from === node);
  const inbound = model.calls.filter(call => call.to === node);
  if (!sample) renderProjectExercise(panel, node, { ts, model, inbound, outbound, open });
  if (outbound.length) {
    panel.append(el('h3', 'Chiamate in partenza'));
    for (const call of outbound) {
      const row = el('div', undefined, 'jump');
      row.append(button('Riga ' + call.line, () => open(node, call.line)));
      if (call.to) row.append(button('Apri ' + call.to.name, () => open(call.to, call.to.start)));
      else row.append(el('span', call.name + (call.module ? ' · da ' + call.module : ' · destinazione non verificata'), 'muted'));
      panel.append(row);
    }
  }
  if (inbound.length) {
    panel.append(el('h3', 'Chi usa questo codice'));
    for (const call of inbound) {
      panel.append(button(call.from.name + ' · Riga ' + call.line, () => open(call.from, call.line)));
    }
  }
  if (line) {
    const highlight = code.querySelector('.highlight');
    if (highlight && highlight.offsetTop > code.offsetTop + code.clientHeight - 30) {
      code.scrollTop = highlight.offsetTop - code.offsetTop - 35;
    }
  }
}

function renderNodeTree(panel, node, { children, inScope, inspect, open, root }) {
  if (!children.length) {
    if (!node.path) panel.append(button('Torna alla panoramica', () => open(root)));
    return;
  }
  const details = el('details', undefined, 'node-tree');
  details.open = true;
  const summary = el('summary', node === root ? 'Componenti del progetto' : 'Elementi contenuti');
  const list = el('div', undefined, 'tree-body');
  for (const item of children) {
    const control = button(item.label ?? item.name, () => {
      inspect(item);
      panel.focus({ preventScroll: true });
    });
    if (item.children?.length) {
      const arrow = el('span', '›');
      arrow.setAttribute('aria-hidden', 'true');
      control.append(arrow);
    }
    list.append(control);
  }
  details.append(summary, list);
  panel.append(details);
  if (node !== root && !inScope) panel.append(button('Esplora sottografo', () => open(node)));
}
