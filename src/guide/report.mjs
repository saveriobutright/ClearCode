import { journeyPaths } from '../ui/journey-paths.mjs';
import { explanation, steps } from '../ui/demo.mjs';
import { button, el, flow } from '../ui/dom.mjs';
import { formatResult } from '../analysis/exercise.mjs';

function renderSteps(report, journeySteps, { view, operation, jumpFromGuide }) {
  const list = el('ol', undefined, 'flow-steps request');
  for (const step of journeySteps) {
    const row = el('li');
    row.append(el('strong', step.node ? view.titleFor(step.node, 'general', operation) : operation.title),
      el('p', step.action));
    if (step.source?.path) {
      row.append(button(step.source.path + ' · riga ' + step.line, () => jumpFromGuide(step.source, step.line)));
    }
    list.append(row);
  }
  report.append(list);
}

function renderOperationReport(report, context) {
  const { model, operation, name, sample, jumpFromGuide } = context;
  report.append(el('h1', operation.title), el('p', name), el('p', operation.lead));
  if (operation.route) {
    report.append(el('h2', 'Richiesta HTTP'), el('p', 'Richiesta ' + operation.route.split(' ')[0] + ' per ' + operation.requestPurpose + '.'),
      el('p', operation.route, 'route'));
  }
  if (operation.clientConfig?.node) {
    const { node, line } = operation.clientConfig;
    report.append(button('Configurazione client HTTP · ' + node.path + ' · riga ' + line, () => jumpFromGuide(node, line)));
  }
  for (const mount of operation.routeMounts ?? []) {
    report.append(button('Prefisso ' + mount.path + ' · ' + mount.from.path + ' · riga ' + mount.line,
      () => jumpFromGuide(mount.from, mount.line)));
  }
  if (operation.routeSource) {
    const { node, line } = operation.routeSource;
    report.append(button(node.path + ' · riga ' + line, () => jumpFromGuide(node, line)));
  }
  if (operation.documentation) {
    const { path, line } = operation.documentation;
    report.append(el('p', 'Operazione citata in ' + path + ' · riga ' + line, 'muted'));
  }
  const paths = journeyPaths(model, operation).filter(path => path.steps.length);
  if (paths.length) report.append(el('h2', 'Come si svolge'));
  const [first] = paths;
  if (paths.length === 1) renderSteps(report, first.steps, context);
  if (paths.length > 1) {
    const divergence = first.steps.findIndex((step, index) => paths.some(path => {
      const current = path.steps[index];
      return !current || current.source !== step.source || current.line !== step.line || current.action !== step.action;
    }));
    const prefix = divergence === -1 ? first.steps.length : divergence;
    if (prefix) renderSteps(report, first.steps.slice(0, prefix), context);
    for (const path of paths) {
      if (path.steps.length <= prefix && !path.outcome) continue;
      report.append(el('h3', path.label));
      if (path.steps.length > prefix) renderSteps(report, path.steps.slice(prefix), context);
    }
  }
  if (model.warnings?.some(warning => /rust/i.test(warning)) && operation.refs.some(ref =>
    ref.source?.path && model.calls.some(call => call.from === ref.source && call.line === ref.line && call.module === '@tauri-apps/api/core'))) {
    report.append(el('p', 'Il codice analizzato mostra la richiesta al programma desktop e come la schermata usa il risultato. L’implementazione in Rust è fuori da questa analisi.', 'muted'));
  }
  if (sample && operation.id === 'booking') {
    report.append(el('h2', 'Esempi'), el('p', 'Con 3 posti richiesti e 2 disponibili, il controllo è falso e il servizio restituisce «Posti insufficienti». Con 3 posti disponibili, la richiesta viene accettata.'),
      flow(['3 richiesti · 2 disponibili', '2 ≥ 3 → falso', 'Posti insufficienti']),
      flow(['3 richiesti · 3 disponibili', '3 ≥ 3 → vero', 'Prenotazione accettata']));
    return;
  }
  const participants = new Set([...(operation.start ?? []), ...operation.refs.flatMap(ref => [ref.from, ref.to])]);
  const examples = model.calls.filter(call => call.example && participants.has(call.to)).slice(0, 5);
  if (examples.length || operation.route) report.append(el('h2', 'Esempi'));
  for (const { example } of examples) {
    report.append(el('p', example.title), flow(['Input ' + JSON.stringify(example.inputs), 'Risultato atteso ' + formatResult(example.expected)]));
  }
  if (operation.fields?.length) {
    report.append(el('p', 'Campi letti dal codice: ' + operation.fields.join(', ') + '. Non sono necessariamente tutti obbligatori.'));
  }
  if (operation.route) {
    const operationRoute = operation.route.replace(/:[A-Za-z0-9_]+/g, 'esempio');
    const body = (operation.fields ?? []).filter(field => field.startsWith('body.')).map(field => field.slice(5));
    const payload = body.length ? '\n\n' + JSON.stringify(Object.fromEntries(body.map(key => [key, '<valore>'])), null, 2) : '';
    report.append(el('pre', operationRoute + payload), el('p', 'Esempio illustrativo di richiesta.'));
  }
}

export function renderReport(report, context) {
  const { model, view, mode, operation, name, sample, operations, selectOperation, jumpFromGuide, status } = context;
  report.replaceChildren();
  if (operation) {
    renderOperationReport(report, context);
    return;
  }
  report.append(el('h1', name));
  const mounted = model.interactions.find(ref => ref.mount);
  if (mounted?.to.behavior) {
    report.append(el('h2', 'Come si usa'), el('p', mounted.to.behavior.summary));
    const sections = model.interactions.filter(ref => ref.from === mounted.to && ref.kind === 'render' && ref.to.behavior);
    for (const section of new Set(sections.map(ref => ref.to))) {
      report.append(el('p', section.behavior.summary));
    }
  }
  if (sample) {
    report.append(el('h2', 'Come avviene una prenotazione'),
      flow(['Richiesta', 'Servizio prenotazioni', 'Lettura disponibilità', 'Confronto', 'Esito']),
      el('ol'));
    report.querySelector('ol').append(...steps.map(step => el('li', step[1])));
  }
  if (operations.length) {
    const menu = el('div');
    for (const item of operations) {
      const entry = el('div');
      entry.append(button(item.title, () => selectOperation(item.id)));
      if (item.start.some(node => node.behavior?.summary) || item.route || sample) entry.append(el('p', item.lead));
      menu.append(entry);
    }
    report.append(el('h2', 'Cosa permette di fare'), menu);
  }
  report.append(el('p', status, 'muted'));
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
      const description = !sample && view.explain(file);
      section.append(el('h3', view.titleFor(file, 'general')));
      if (description?.summary) section.append(el('p', description.summary));
      if (file.behavior?.purpose) section.append(el('p', file.behavior.purpose));
      section.append(button(file.path, () => jumpFromGuide(file, 1)));
      const dependencies = importsByFile.get(file) ?? [];
      if (dependencies.length) {
        const list = el('ul');
        list.append(...dependencies.map(item => el('li', 'Riga ' + item.line + ' → ' + item.to.path)));
        section.append(el('p', 'Dipendenze locali'), list);
      }
      const symbols = symbolsByPath.get(file.path) ?? [];
      if (symbols.length) {
        const list = el('ul');
        list.append(...symbols.map(node => el('li', view.titleFor(node, 'general') + ' · riga ' + node.start + '. ' + (node.behavior?.summary ?? explanation(node, sample)))));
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
