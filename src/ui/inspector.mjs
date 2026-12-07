import { isEnglish, t } from '../i18n.mjs';
import { conceptFor } from '../analysis/teaching.mjs';
import { explanation } from './demo.mjs';
import { button, el } from './dom.mjs';
import { renderProjectExercise } from './exercise-panel.mjs';

export function renderInspector(panel, node, line, { model, view, operation, mode, sample, open, children, inScope, inspect, renderTrace, showGuide, followFrom, ts }) {
  const simple = mode === 'general';
  const title = item => view.titleFor(item, mode, operation);
  if (panel.dataset.path !== (node.path ?? node.name) || line) panel.scrollTop = 0;
  panel.dataset.path = node.path ?? node.name;
  panel.replaceChildren(el('p', t('Esplora'), 'inspector-label'), el('h2', node === model.root && operation ? operation.title : title(node)));
  if (sample || operation) renderTrace(panel);
  if (node === model.root && operation) {
    panel.append(el('p', operation.lead));
    panel.append(el('p', t('Il diagramma segue i riferimenti riconoscibili nel sorgente. Condizioni ed errori possono produrre percorsi diversi.'), 'muted'));
    if (operation.evidence?.path) panel.append(button(t('Apri il punto di ingresso'), () => open(operation.evidence, operation.evidenceLine ?? operation.evidence.start)));
    panel.append(button(t('Leggi il flusso nella guida'), () => showGuide()));
    if (operation.route) {
      const request = el('details', undefined, 'inspector-source node-tree');
      const body = el('div', undefined, 'request-details');
      body.append(el('p', t("Richiesta") + " " + operation.route.split(' ')[0] + ' per ' + operation.requestPurpose + '.'),
        el('code', operation.route));
      if (operation.routeSource) {
        const { node, line } = operation.routeSource;
        body.append(button(t('Apri la dichiarazione della rotta'), () => open(node, line)));
      }
      request.append(el('summary', t('Richiesta HTTP')), body);
      panel.append(request);
    }
    return;
  }
  if (simple && (node.path || node.kind === 'concept')) renderPlainDescription(panel, view.explain(node, operation), inspect, title);
  if (!node.path) {
    if (node === model.root && model.context?.summary) {
      panel.append(el('p', model.context.summary.text), el('p', model.context.path + " · " + t("Riga") + " " + model.context.summary.line, 'muted'));
    }
    const instructions = {
      root: mode === 'general'
        ? t('Seleziona un componente per vedere cosa fa, chi lo usa e a quali parti è collegato.')
        : t('Le frecce piene indicano chiamate. Quelle tratteggiate indicano import o riferimenti di tipo. Apri un file per esplorare il codice.'),
      area: mode === 'general'
        ? t('Seleziona un componente per vedere il suo ruolo e i suoi collegamenti.')
        : t('Apri un file per vedere il codice e i collegamenti.'),
      concept: t('Qui trovi i file associati a questo concetto.'),
    };
    if (!(simple && node.kind === 'concept')) {
      if (node.summary) panel.append(el('p', t(node.summary)));
      panel.append(el('p', instructions[node.kind]));
      renderNodeTree(panel, node, { children, inScope, inspect, open, root: model.root, title });
    } else {
      for (const file of node.children) {
        panel.append(button(node.children.length === 1 ? t('Apri il codice') : t("Apri") + " " + file.name, () => open(file, file.start)));
      }
    }
    return;
  }
  const technical = simple ? el('details', undefined, 'inspector-source') : panel;
  if (simple) {
    technical.open = line !== undefined;
    technical.append(el('summary', t('Codice e dettagli tecnici')));
    panel.append(technical);
  }
  technical.append(el('p', node.path + " · " + t("Riga") + " " + (line ?? node.start), 'muted'));
  if (!sample && node.kind === 'function') panel.append(button(t('Segui da qui'), () => followFrom(node)));
  const description = isEnglish && !sample ? view.explain(node, operation).summary
    : explanation(node, sample) ?? (node.kind === 'file' && !sample ? conceptFor(node).summary : undefined);
  if (description && !simple) panel.append(el('p', description));
  if (node.kind === 'file' && !sample && !description && !simple) {
    const entrypoints = node.children.filter(item => item.public).map(item => item.name);
    panel.append(el('p', entrypoints.length ? 'Altro codice può usare questi elementi esportati: ' + entrypoints.join(', ') + '.'
      : 'Questo file contiene ' + node.children.length + ' elementi navigabili. Esplora i nodi e i riferimenti per vedere come viene usato.'));
  }
  renderNodeTree(technical, node, { children, inScope, inspect, open, root: model.root, title });
  const nodeNotes = !sample ? node.notes ?? [] : [];
  if (nodeNotes.length) {
    const section = el('section', undefined, 'lesson-notes');
    section.append(el('h3', t('Come si legge')));
    for (const note of nodeNotes) {
      const row = el('div', undefined, 'jump');
      row.append(button(t("Riga") + " " + note.line, () => open(node, note.line)), el('span', note.text));
      section.append(row);
    }
    technical.append(section);
  }
  const code = el('div', undefined, 'code');
  code.tabIndex = 0;
  code.setAttribute('aria-label', t('Codice sorgente'));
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
  technical.append(code);
  if (node.kind === 'file') {
    const imports = model.imports.filter(item => item.from === node);
    if (imports.length) {
      technical.append(el('h3', t('Dipendenze del file')));
      for (const item of imports) {
        const row = el('div', undefined, 'jump');
        row.append(button(t("Riga") + " " + item.line, () => open(node, item.line)));
        if (item.to) row.append(button(t("Apri") + " " + item.to.name, () => open(item.to, item.to.start)));
        else row.append(el('span', item.name + (item.name.startsWith('.') ? ' · file non indicizzato' : ' · modulo non indicizzato')));
        if (item.kind === 'type') row.append(el('span', t('Solo tipi'), 'muted'));
        technical.append(row);
      }
    }
  }
  const outbound = model.calls.filter(call => call.from === node);
  const inbound = model.calls.filter(call => call.to === node);
  if (!sample) renderProjectExercise(technical, node, { ts, model, inbound, outbound, open });
  if (outbound.length) {
    technical.append(el('h3', t('Chiamate in partenza')));
    for (const call of outbound) {
      const row = el('div', undefined, 'jump');
      row.append(button(t("Riga") + " " + call.line, () => open(node, call.line)));
      if (call.to) row.append(button(t("Apri") + " " + call.to.name, () => open(call.to, call.to.start)));
      else row.append(el('span', call.name + (call.module ? ' · da ' + call.module : ' · destinazione non verificata'), 'muted'));
      technical.append(row);
    }
  }
  if (inbound.length) {
    technical.append(el('h3', t('Chi usa questo codice')));
    for (const call of inbound) {
      technical.append(button(call.from.name + " · " + t("Riga") + " " + call.line, () => open(call.from, call.line)));
    }
  }
  if (line) {
    const highlight = code.querySelector('.highlight');
    if (highlight && highlight.offsetTop > code.offsetTop + code.clientHeight - 30) {
      code.scrollTop = highlight.offsetTop - code.offsetTop - 35;
    }
  }
}

function renderPlainDescription(panel, description, inspect, title) {
  const facts = el('dl', undefined, 'inspector-facts');
  for (const [label, value] of [[t('Cos’è'), description.category], [t('Cosa fa'), description.summary], [t('A cosa serve'), description.purpose]]) {
    facts.append(el('dt', label), el('dd', value));
  }
  panel.append(facts, el('h3', t('Collegamenti')));
  if (!description.usedBy.length && !description.uses.length) {
    panel.append(el('p', t('Nessun collegamento diretto rilevato nei file importati.'), 'muted'));
    return;
  }
  for (const [heading, links] of [
    [t('Avviato da'), description.usedBy.filter(link => link.kind === 'trigger')],
    [t('Riceve la richiesta da'), description.usedBy.filter(link => link.kind === 'request-origin')],
    [t('Riceve la risposta da'), description.usedBy.filter(link => link.kind === 'server-response')],
    [t('Segue la richiesta di'), description.usedBy.filter(link => link.kind === 'after-request')],
    [t('Compare in'), description.usedBy.filter(link => link.kind === 'render')],
    [t('Lo usa o lo richiama'), description.usedBy.filter(link => link.kind === 'call')],
    [t('Lo include'), description.usedBy.filter(link => link.kind === 'import')],
    [t('Invia la richiesta a'), description.uses.filter(link => link.kind === 'server-request')],
    [t('Dopo la risposta'), description.uses.filter(link => link.kind === 'continuation')],
    [t('Se la richiesta fallisce'), description.uses.filter(link => link.kind === 'error-handler')],
    [t('Componenti che usa'), description.uses.filter(link => ['call', 'render', 'import', 'trigger'].includes(link.kind))],
  ]) {
    if (!links.length) continue;
    const list = el('ul', undefined, 'inspector-links');
    for (const { target } of links) {
      const row = el('li');
      row.append(button(title(target), () => inspect(target)));
      list.append(row);
    }
    panel.append(el('h4', heading), list);
  }
}

function renderNodeTree(panel, node, { children, inScope, inspect, open, root, title }) {
  if (!children.length) {
    if (!node.path) panel.append(button(t('Torna alla panoramica'), () => open(root)));
    return;
  }
  if (inScope) return;
  const details = el('details', undefined, 'node-tree');
  details.open = true;
  const summary = el('summary', node === root ? t('Componenti del progetto') : t('Elementi contenuti'));
  const list = el('div', undefined, 'tree-body');
  for (const item of children) {
    const control = button(title(item), () => {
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
  if (node !== root) panel.append(button(t('Esplora sottografo'), () => open(node)));
}
