import { fileOf } from '../analysis/operations.mjs';
import { conceptFor } from '../analysis/teaching.mjs';
import { explanation, steps } from '../ui/demo.mjs';
import { button, el, flow } from '../ui/dom.mjs';
import { formatResult } from '../analysis/exercise.mjs';

function readableNode(node, sample) {
  const file = fileOf(node);
  return node.test ?? (node.kind === 'file' && !sample ? conceptFor(node).title
    : node.name.startsWith('Callback di ') && file ? file.parent.label
    : node.label ?? node.name);
}

function renderOperationReport(report, { model, view, mode, operation, name, sample, jumpFromGuide }) {
  report.append(el('h1', operation.title), el('p', name), el('p', operation.lead));
  if (operation.route) report.append(el('p', operation.route, 'route'));
  const architecture = view.layout(model.root, mode, operation).regions.map(region => region.area.label);
  if (architecture.length) {
    const list = el('ul');
    list.append(...architecture.map(area => el('li', area)));
    report.append(el('h2', 'Componenti coinvolti'), list);
  }
  report.append(el('p', 'Ricostruzione statica. I passaggi dedotti derivano dai riferimenti nel codice e gli esiti elencati possono appartenere a rami diversi.', 'muted'));
  for (const [phase, heading] of [['request', 'Percorso della richiesta'], ['response', 'Percorso della risposta']]) {
    const list = el('ol', undefined, 'flow-steps ' + phase);
    const rows = operation.refs.filter(ref => ref.phase === phase);
    report.append(el('h2', heading));
    if (!rows.length) {
      report.append(el('p', phase === 'response' ? 'L’analisi non ha individuato un ritorno attraverso più componenti.' : 'Il lavoro rilevato avviene nel punto di ingresso.'));
      continue;
    }
    for (const ref of rows) {
      const row = el('li');
      row.append(el('strong', readableNode(ref.from, sample) + ' → ' + readableNode(ref.to, sample)),
        el('p', ref.text + (ref.inferred ? ' Passaggio dedotto.' : '')));
      if (ref.source?.path) row.append(button(ref.source.path + ' · riga ' + ref.line, () => jumpFromGuide(ref.source, ref.line)));
      list.append(row);
    }
    report.append(list);
  }
  report.append(el('h2', 'Esempi'));
  if (sample && operation.id === 'booking') {
    report.append(el('p', 'Con 3 posti richiesti e 2 disponibili, il controllo è falso e il servizio restituisce «Posti insufficienti». Con 3 posti disponibili, la richiesta viene accettata.'),
      flow(['3 richiesti · 2 disponibili', '2 ≥ 3 → falso', 'Posti insufficienti']),
      flow(['3 richiesti · 3 disponibili', '3 ≥ 3 → vero', 'Prenotazione accettata']));
    return;
  }
  const participants = new Set([...(operation.start ?? []), ...operation.refs.flatMap(ref => [ref.from, ref.to])]);
  const examples = model.calls.filter(call => call.example && participants.has(call.to)).slice(0, 5);
  for (const { example } of examples) {
    report.append(el('p', example.title), flow(['Input ' + JSON.stringify(example.inputs), 'Risultato atteso ' + formatResult(example.expected)]));
  }
  if (operation.fields?.length) {
    report.append(el('p', 'Campi letti dal codice: ' + operation.fields.join(', ') + '. Non sono necessariamente tutti obbligatori.'));
  }
  if (operation.route) {
    const operationRoute = operation.route.replace(/:[A-Za-z0-9_]+/g, 'esempio');
    const body = (operation.fields ?? []).filter(field => field.startsWith('body.')).map(field => field.slice(5));
    const examplesByKey = new Map([['title', 'Un libro di esempio'], ['author', 'Autore di esempio'], ['publishYear', 2024]]);
    const payload = body.length ? '\n\n' + JSON.stringify(Object.fromEntries(body.map(key => [key, examplesByKey.get(key) ?? '<valore>'])), null, 2) : '';
    report.append(el('pre', operationRoute + payload), el('p', 'Esempio illustrativo di richiesta. Gli esiti e i rispettivi riferimenti sono elencati nel percorso della risposta.'));
  } else if (!examples.length) {
    report.append(el('p', 'I dati di esempio dei test non sono stati individuati per questa operazione.'));
  }
}

export function renderReport(report, context) {
  const { model, view, mode, operation, name, sample, selectOperation, status } = context;
  report.replaceChildren();
  if (operation) {
    renderOperationReport(report, context);
    return;
  }
  report.replaceChildren(el('h1', name), el('p', 'Guida alla lettura del progetto'), el('p', status));
  if (sample) {
    report.append(el('h2', 'Come avviene una prenotazione'),
      flow(['Richiesta', 'Servizio prenotazioni', 'Lettura disponibilità', 'Confronto', 'Esito']),
      el('ol'));
    report.querySelector('ol').append(...steps.map(step => el('li', step[1])));
  }
  if (operations.length) {
    const menu = el('div', undefined, 'operation-links');
    for (const item of operations) menu.append(button(item.title, () => selectOperation(item.id)));
    report.append(el('h2', 'Operazioni individuate'), menu);
  }
  const overview = view.layout(model.root, mode);
  if ([...overview.edges.values()].some(targets => targets.size)) {
    report.append(el('h2', 'Collegamenti tra aree'));
    for (const [source, targets] of overview.edges) {
      for (const target of targets) {
        report.append(flow([source.label, overview.callEdges.get(source).has(target) ? 'Chiama' : 'Importa o usa un tipo di', target.label]));
      }
    }
  }
  const importsByFile = Map.groupBy(model.imports.filter(item => item.to), item => item.from);
  const callsByPath = Map.groupBy(model.calls.filter(call => call.to), call => call.from.path);
  const symbolsByPath = Map.groupBy(model.nodes.filter(node => node.path && node.kind !== 'file'), node => node.path);
  for (const { area } of overview.regions) {
    const section = el('section');
    section.append(el('h2', area.label ?? area.name));
    if (area.summary) section.append(el('p', area.summary));
    for (const file of area.children) {
      section.append(el('h3', file.path));
      const summary = !sample && conceptFor(file).summary;
      if (summary) section.append(el('p', summary));
      const dependencies = importsByFile.get(file) ?? [];
      if (dependencies.length) {
        const list = el('ul');
        list.append(...dependencies.map(item => el('li', 'Riga ' + item.line + ' → ' + item.to.path)));
        section.append(el('p', 'Dipendenze locali'), list);
      }
      const symbols = symbolsByPath.get(file.path) ?? [];
      if (symbols.length) {
        const list = el('ul');
        list.append(...symbols.map(node => el('li', node.name + ' · riga ' + node.start + '. ' + explanation(node, sample))));
        section.append(list);
      }
      const linked = callsByPath.get(file.path) ?? [];
      if (linked.length) {
        const list = el('ul');
        list.append(...linked.map(call => el('li', call.from.name + ' · riga ' + call.line
          + ' → ' + call.to.name + ' (' + call.to.path + ', riga ' + call.to.start + ')')));
        section.append(el('p', 'Chiamate collegate'), list);
      }
    }
    report.append(section);
  }
  if (sample) {
    report.append(el('h2', 'Prova il caso limite'), el('pre', 'return disponibili >= richiesti;'),
      el('p', 'Imposta tre posti richiesti e tre disponibili. Sostituisci >= con > e prevedi l’esito.'),
      flow(['3 disponibili · 3 richiesti', '3 ≥ 3 → vero', 'Prenotazione accettata']),
      flow(['3 disponibili · 3 richiesti', '3 > 3 → falso', 'Posti insufficienti']));
  }
}
