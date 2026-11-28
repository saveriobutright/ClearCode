import { analyze, analyzeComparison, isSource } from './analysis.mjs';
import { createScene } from './scene.mjs';
import { createGraphView } from './graph-view.mjs';
import { conceptFor } from './teaching.mjs';
import { defaultInputs, runExercise } from './exercise.mjs';
import { discoverOperations, fileOf } from './operations.mjs';
import { readRepository, repositoryAddress, repositoryExample } from './github.mjs';
import { changeTheme, installCommandMenu, installDialogs, installTheme, openDialog, toast } from './interface.mjs';
import { downloadGuidePdf } from './guide-pdf.mjs';
import { demo } from './demo.mjs';

if (document.readyState === 'loading') {
  await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}
const ts = globalThis.ts;
const $ = selector => document.querySelector(selector);
const scene = createScene($('#graph'), inspectFromMap);
const repoCache = new Map();
let activeRepo;
let model, view, name, sample, scope, layout, selection, selectedLine, traceIndex, importId = 0;
let mode = 'general';
let operations = [], operation, repositoryRequest;
const demoConcepts = new Map([
  ['interfaccia/prenota.ts', { title: 'Richiedi una prenotazione', summary: 'L’utente indica quanti posti vuole. La richiesta passa al servizio di prenotazione.' }],
  ['servizi/prenotazioni.ts', { title: 'Prenotazione', summary: 'Il servizio legge i posti disponibili e decide se accettare la richiesta.' }],
  ['servizi/disponibilita.ts', { title: 'Verifica disponibilità', summary: 'Confronta i posti richiesti con quelli disponibili. Se bastano, il controllo passa.' }],
  ['dati/posti.ts', { title: 'Posti disponibili', summary: 'Fornisce il numero di posti liberi che il servizio usa per verificare la richiesta.' }],
]);
const explanations = {
  inviaRichiesta: 'Passa al servizio il numero di posti richiesti dall’utente.',
  creaPrenotazione: 'Legge i posti disponibili, li confronta con quelli richiesti e restituisce l’esito.',
  leggiPosti: 'Simula una lettura dei dati. In questo esempio ci sono due posti disponibili.',
  verificaDisponibilita: 'Confronta i posti disponibili con la richiesta. Se i due valori coincidono, la richiesta è accettata.',
};

function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, action) {
  const element = el('button', label);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}

function explanation(node) {
  return (sample && explanations[node.name]) || node.summary;
}

function loadProject(title, files, isDemo, omitted = 0, result = analyze(ts, files, { parseSvelte: globalThis.svelte?.parse, semanticAreas: !isDemo }), preserve = false) {
  const previous = preserve ? operation?.id : undefined;
  const previousNode = preserve ? selection : undefined;
  const previousScope = preserve ? scope : undefined;
  const previousLine = preserve ? selectedLine : undefined;
  model = result;
  view = createGraphView(result, isDemo ? demoConcepts : new Map());
  name = title;
  sample = isDemo;
  if (!preserve) mode = 'general';
  updateModeControls();
  operations = discoverOperations(model, sample);
  operation = operations.find(item => item.id === previous);
  updateOperationControls(true);
  traceIndex = undefined;
  $('#project').textContent = name;
  $('#scope').textContent = sample ? 'Progetto di esempio' : 'Progetto importato';
  renderProjectStatus(files.length, omitted);
  $('#graph-skeleton').hidden = true;
  const remap = old => old?.kind === 'root' ? model.root : old && model.nodes.find(node =>
    node.kind === old.kind && node.name === old.name && node.path === old.path);
  const node = remap(previousNode);
  const context = remap(previousScope);
  if (node && context && (!previous || operation)) {
    scope = context;
    layout = view.layout(scope, mode, operation);
    scene.set(layout);
    open(node, previousLine ? Math.min(previousLine, node.end ?? previousLine) : undefined, true);
  } else open(model.root);
  renderExercise();
  if (!$('#guide').hidden) renderReport();
}

function renderProjectStatus(fileCount, omitted) {
  const status = $('#status');
  const oldValues = new Map([...status.querySelectorAll('[data-stat]')].map(item => [item.dataset.stat, item.textContent]));
  const quantities = new Intl.NumberFormat('it');
  const figures = [
    [fileCount, 'file'],
    [model.nodes.filter(node => node.kind === 'function').length, 'funzioni e metodi', 'funzione o metodo'],
    [operations.length, 'operazioni individuate', 'operazione individuata'],
    [model.calls.filter(call => call.to).length, 'chiamate locali risolte', 'chiamata locale risolta'],
    [model.imports.filter(item => item.to).length, 'riferimenti tra file', 'riferimento tra file'],
  ];
  status.replaceChildren();
  for (const [count, caption, singular] of figures) {
    if (!count && status.childNodes.length) continue;
    if (status.childNodes.length) status.append(' · ');
    const value = quantities.format(count);
    const prior = oldValues.get(caption);
    const number = el('span', undefined, 'stat-value');
    number.dataset.stat = caption;
    if (prior && prior !== value) number.dataset.before = prior;
    number.append(el('span', value));
    status.append(number, ' ' + (count === 1 && singular ? singular : caption));
  }
  if (model.warnings.length) status.append(' · Script Svelte non leggibili: ' + model.warnings.join(', '));
  if (omitted) status.append(' · ' + quantities.format(omitted) + ' file esclusi (generati o oltre i limiti)');
}

function inspectFromMap(node) {
  inspect(node);
  const panel = $('#inspector');
  if (matchMedia('(max-width: 740px)').matches) panel.scrollIntoView({ block: 'nearest' });
}

function inspect(node) {
  open(node, undefined, true);
}

function open(node, line, keepScope = false) {
  selection = node;
  selectedLine = line;
  const nextScope = node.kind === 'function' && !node.children.length ? view.parent(node, mode) : node;
  if (!keepScope && nextScope !== scope) {
    scope = nextScope;
    layout = view.layout(scope, mode, operation);
    scene.set(layout);
  }
  scene.focus(node);
  $('#graph-empty').hidden = layout.nodes.length > 0;
  const hierarchy = [];
  for (let item = node; item; item = view.parent(item, mode)) hierarchy.unshift(item);
  $('#crumbs').replaceChildren(...hierarchy.flatMap((item, index) => [
    ...(index ? [el('span', '›', 'muted')] : []), button(item.label ?? item.name, () => item === model.root ? open(item) : inspect(item)),
  ]));
  $('#nodes').replaceChildren(...layout.nodes.map(item => {
    const control = button(item.label ?? item.name, () => inspectFromMap(item));
    if (item === node) control.setAttribute('aria-current', 'true');
    return control;
  }));
  const panel = $('#inspector');
  if (panel.dataset.path !== (node.path ?? node.name) || line) panel.scrollTop = 0;
  panel.dataset.path = node.path ?? node.name;
  panel.replaceChildren(el('p', 'Esplora', 'inspector-label'), el('h2', node === model.root && operation ? operation.title : node.label ?? node.name));
  if (sample) renderTrace(panel);
  if (node === model.root && operation) {
    panel.append(el('p', operation.lead));
    if (operation.route) panel.append(el('p', operation.route, 'muted'));
    panel.append(el('p', 'Il diagramma segue i riferimenti riconoscibili nel sorgente. Condizioni ed errori possono produrre percorsi diversi.', 'muted'));
    if (operation.evidence?.path) panel.append(button('Apri il punto di ingresso', () => open(operation.evidence, operation.evidenceLine)));
    panel.append(button('Leggi il flusso nella guida', () => showGuide(true)));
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
    renderNodeTree(panel, node);
    return;
  }
  panel.append(el('p', node.path + ' · Riga ' + (line ?? node.start), 'muted'));
  const description = explanation(node) ?? (node.kind === 'file' && !sample ? conceptFor(node).summary : undefined);
  if (description) panel.append(el('p', description));
  if (node.kind === 'file' && !sample && !description) {
    const entrypoints = node.children.filter(item => item.public).map(item => item.name);
    panel.append(el('p', entrypoints.length ? 'Altro codice può usare questi elementi esportati: ' + entrypoints.join(', ') + '.'
      : 'Questo file contiene ' + node.children.length + ' elementi navigabili. Esplora i nodi e i riferimenti per vedere come viene usato.'));
  }
  renderNodeTree(panel, node);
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
  if (!sample) renderProjectExercise(panel, node, inbound, outbound);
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

function renderNodeTree(panel, node) {
  const children = (scope === node ? layout : view.layout(node, mode, operation)).nodes;
  if (!children.length) {
    if (!node.path) panel.append(button('Torna alla panoramica', () => open(model.root)));
    return;
  }
  const details = el('details', undefined, 'node-tree');
  details.open = true;
  const summary = el('summary', node === model.root ? 'Componenti del progetto' : 'Elementi contenuti');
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
  if (node !== model.root && scope !== node) panel.append(button('Esplora sottografo', () => open(node)));
}

const steps = [
  ['inviaRichiesta', 'L’utente chiede tre posti.'],
  ['creaPrenotazione', 'Il servizio riceve la richiesta.'],
  ['leggiPosti', 'Il servizio legge la disponibilità e ottiene due posti.'],
  ['verificaDisponibilita', 'Il confronto 2 ≥ 3 è falso.'],
  ['creaPrenotazione', 'Il servizio restituisce “Posti insufficienti”.'],
];

function renderTrace(panel) {
  if (traceIndex === undefined) {
    panel.append(button('Segui una prenotazione', () => trace(0)));
    return;
  }
  panel.append(el('p', (traceIndex + 1) + ' di ' + steps.length + ' · ' + steps[traceIndex][1]));
  const controls = el('div', undefined, 'jump');
  if (traceIndex > 0) controls.append(button('Indietro', () => trace(traceIndex - 1)));
  if (traceIndex + 1 < steps.length) controls.append(button('Avanti', () => trace(traceIndex + 1)));
  controls.append(button('Chiudi percorso', () => { traceIndex = undefined; open(model.root); }));
  panel.append(controls);
}

function trace(index) {
  traceIndex = index;
  const node = model.nodes.find(item => item.name === steps[index][0]);
  open(node, index === 4 ? node.start + 3 : node.start);
}

function flow(labels) {
  const diagram = el('div', undefined, 'flow');
  labels.forEach((label, index) => {
    if (index) diagram.append(document.createTextNode('→'));
    diagram.append(el('span', label));
  });
  return diagram;
}

function renderExercise() {
  const panel = $('#exercise');
  panel.replaceChildren();
  if (!sample) return;
  const title = el('h2', 'Prova il confronto');
  panel.append(title, el('p', 'Imposta entrambi i valori a 3. Prevedi il risultato, poi sostituisci >= con > e riprova.'));
  function input(label, value) {
    const wrapper = el('label', label + ' ');
    const field = el('input');
    field.type = 'number';
    field.min = 0;
    field.step = 1;
    field.value = value;
    wrapper.append(field);
    panel.append(wrapper);
    return field;
  }
  const requested = input('Posti richiesti', 3);
  const available = input('Posti disponibili', 2);
  const edit = el('textarea');
  edit.rows = 2;
  edit.value = 'return disponibili >= richiesti;';
  edit.spellcheck = false;
  edit.setAttribute('aria-label', 'Istruzione da provare');
  const result = el('div');
  result.setAttribute('role', 'status');
  function run() {
    try {
      const values = { richiesti: requested.valueAsNumber, disponibili: available.valueAsNumber };
      if (!Object.values(values).every(value => Number.isInteger(value) && value >= 0)) throw new Error('Inserisci un numero intero non negativo per entrambi i valori.');
      const comparison = analyzeComparison(ts, edit.value, values);
      result.replaceChildren(flow(['Richiesti ' + values.richiesti + ' · Disponibili ' + values.disponibili,
        comparison.condition + ' → ' + (comparison.accepted ? 'vero' : 'falso'),
        comparison.accepted ? 'Prenotazione accettata' : 'Posti insufficienti']));
    } catch (error) {
      result.textContent = error.message;
    }
  }
  const editorLabel = el('label', 'Istruzione da provare', 'editor-label');
  editorLabel.append(edit);
  panel.append(editorLabel, button('Esegui confronto', run), result);
  run();
}

function renderProjectExercise(panel, node, inbound, outbound) {
  const relevant = node.kind === 'file' ? model.calls.filter(call => call.from.path === node.path || call.to?.path === node.path) : [...inbound, ...outbound];
  const tests = new Map();
  for (const call of relevant) {
    if (call.from.test && call.to) tests.set(call.from, call);
  }
  tests.delete(node);
  if (tests.size) panel.append(el('h3', 'Test nel progetto'));
  for (const [test, call] of tests) panel.append(button(test.name, () => open(test, call.line)));
  const examples = node.test ? outbound.filter(call => call.example) : inbound.filter(call => call.example);
  const candidates = examples.map(call => ({ node: call.to, example: call.example, inputs: call.example.inputs }));
  if (!candidates.length && node.exercise && !node.test) {
    const values = defaultInputs(node.exercise.types);
    if (values.every(value => value !== undefined)) candidates.push({ node, inputs: values });
  }
  const supported = candidates.filter(candidate => {
    try {
      runExercise(ts, candidate.node.exercise, candidate.node.exercise.code, candidate.inputs);
      return true;
    } catch { return false; }
  });
  if (!supported.length) {
    if (node.kind === 'function') panel.append(el('p', 'Nessuna prova eseguibile qui. Il banco di prova supporta solo alcune funzioni isolate e alcuni casi con valori espliciti.', 'muted'));
    return;
  }
  const section = el('section', undefined, 'function-exercise');
  section.append(el('h3', 'Prova la funzione'));
  const selector = el('select');
  const selectLabel = el('label', 'Caso di prova ');
  selector.setAttribute('aria-label', 'Caso di prova');
  supported.forEach(({ example, node: fn }, index) => {
    const option = el('option', (index + 1) + ' · ' + (example?.title ?? fn.name));
    option.value = index;
    selector.append(option);
  });
  selectLabel.append(selector);
  if (supported.length > 1) section.append(selectLabel);
  const fields = el('div');
  section.append(fields);
  function loadCase() {
    const { node: fn, example, inputs } = supported[Number(selector.value)];
    const definition = fn.exercise;
    const guidance = el('p', 'Usa il caso di partenza oppure modifica gli argomenti o il corpo di ' + fn.name + '.');
    const argumentsFields = el('div');
    const readArguments = definition.names.map((name, index) => {
      const initial = inputs[index];
      const label = el('label', 'Parametro ' + name);
      const editor = el('textarea');
      editor.rows = typeof initial === 'string' && initial.includes('\n') ? 3 : 1;
      editor.maxLength = 5000;
      editor.value = typeof initial === 'string' ? initial : JSON.stringify(initial);
      label.append(editor);
      argumentsFields.append(label);
      return () => typeof initial === 'string' ? editor.value : JSON.parse(editor.value);
    });
    const codeLabel = el('label', 'Corpo della funzione');
    const codeInput = el('textarea');
    codeInput.rows = 6;
    codeInput.maxLength = 5000;
    codeInput.spellcheck = false;
    codeInput.value = definition.code;
    codeLabel.append(codeInput);
    const result = el('div');
    result.setAttribute('role', 'status');
    fields.replaceChildren(guidance);
    if (example) fields.append(button('Vai al caso di partenza', () => open(example.from, example.line)));
    fields.append(argumentsFields, codeLabel, button('Esegui prova', () => {
      try {
        const values = readArguments.map(read => read());
        const outcome = runExercise(ts, definition, codeInput.value, values);
        const actual = formatResult(outcome.result);
        const output = ['Input ' + JSON.stringify(values), ...outcome.branches.slice(0, 12).map(branch => branch.condition + ' → ' + (branch.passed ? 'vero' : 'falso')), 'Risultato ' + actual];
        if (example && JSON.stringify(values) === JSON.stringify(inputs)) {
          const expected = formatResult(example.expected);
          output.push(expected === actual ? 'Corrisponde al test esistente' : 'Atteso dal test: ' + expected);
        }
        result.replaceChildren(flow(output));
      } catch (error) {
        result.textContent = error instanceof SyntaxError ? 'Controlla il formato dei parametri. Usa un numero, true o false, null oppure un array JSON valido.' : error.message;
      }
    }), result);
  }
  selector.addEventListener('change', loadCase);
  loadCase();
  panel.append(section);
}

function formatResult(value) {
  let remaining = 120;
  function stringify(item) {
    if (--remaining < 0) throw new Error('Il risultato è troppo grande da visualizzare.');
    if (Array.isArray(item)) return '[' + item.map(stringify).join(', ') + ']';
    if (item !== null && typeof item === 'object') throw new Error('Il risultato non è un valore visualizzabile.');
    if (typeof item === 'number' && !Number.isFinite(item)) return String(item);
    if (Object.is(item, -0)) return '-0';
    return JSON.stringify(item) ?? 'undefined';
  }
  return stringify(value);
}

function updateModeControls() {
  for (const control of document.querySelectorAll('[data-graph-mode]')) {
    control.setAttribute('aria-pressed', String(control.dataset.graphMode === mode));
  }
}

function updateOperationControls(rebuild = false) {
  for (const select of [$('#operation'), $('#guide-operation')]) {
    if (rebuild) {
      const overview = el('option', 'Tutte le operazioni');
      overview.value = '';
      select.replaceChildren(overview, ...operations.map(item => {
        const option = el('option', item.title + (item.route ? ' · ' + item.route.split(' ')[0] : ''));
        option.value = item.id;
        return option;
      }));
      select.disabled = !operations.length;
    }
    select.value = operation?.id ?? '';
  }
  $('#legend').hidden = !operation;
  $('#operation-empty').hidden = Boolean(operations.length);
}

function selectOperation(id, withUndo = false) {
  const previous = operation?.id ?? '';
  if (previous === id) return;
  operation = operations.find(item => item.id === id);
  if (withUndo) {
    const project = model;
    toast(operation?.title ?? 'Panoramica ripristinata', { undo: () => {
      if (model === project && (operation?.id ?? '') === id) selectOperation(previous);
    } });
  }
  updateOperationControls();
  traceIndex = undefined;
  scope = undefined;
  open(model.root);
  if (!$('#guide').hidden) renderReport();
}

function showGuide(scroll) {
  $('#guide').hidden = false;
  $('#show-guide').setAttribute('aria-expanded', 'true');
  renderReport();
  if (scroll) $('#guide').scrollIntoView({ block: 'start' });
}

function jumpFromGuide(node, line) {
  open(node, line);
  $('.workspace').scrollIntoView({ block: 'start' });
}

function readableNode(node) {
  const file = fileOf(node);
  return node.test ?? (node.kind === 'file' && !sample ? conceptFor(node).title
    : node.name.startsWith('Callback di ') && file ? file.parent.label
    : node.label ?? node.name);
}

function renderOperationReport(report) {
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
      row.append(el('strong', readableNode(ref.from) + ' → ' + readableNode(ref.to)),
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

function renderReport() {
  const report = $('#report');
  report.replaceChildren();
  if (operation) {
    renderOperationReport(report);
    return;
  }
  report.replaceChildren(el('h1', name), el('p', 'Guida alla lettura del progetto'), el('p', $('#status').textContent));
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
  for (const { area } of overview.regions) {
    const section = el('section');
    section.append(el('h2', area.label ?? area.name));
    if (area.summary) section.append(el('p', area.summary));
    for (const file of area.children) {
      section.append(el('h3', file.path));
      const summary = !sample && conceptFor(file).summary;
      if (summary) section.append(el('p', summary));
      const dependencies = model.imports.filter(item => item.from === file && item.to);
      if (dependencies.length) {
        const list = el('ul');
        list.append(...dependencies.map(item => el('li', 'Riga ' + item.line + ' → ' + item.to.path)));
        section.append(el('p', 'Dipendenze locali'), list);
      }
      const symbols = model.nodes.filter(node => node.path === file.path && node !== file);
      if (symbols.length) {
        const list = el('ul');
        list.append(...symbols.map(node => el('li', node.name + ' · riga ' + node.start + '. ' + explanation(node))));
        section.append(list);
      }
      const linked = model.calls.filter(call => call.from.path === file.path && call.to);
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

function beginImport() {
  repositoryRequest?.abort();
  repositoryRequest = new AbortController();
  return { id: ++importId, signal: repositoryRequest.signal };
}

function setActivity(message) {
  const activity = $('#activity');
  activity.hidden = !message;
  activity.textContent = message;
  $('.workspace').setAttribute('aria-busy', String(Boolean(message)));
}

function analyzeFiles(files, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker('/analyzer-worker.js');
    function finish(handler, value) {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      handler(value);
    }
    function onAbort() { finish(reject, signal.reason); }
    signal.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', ({ data }) => {
      if (data.error) finish(reject, new Error(data.error));
      else finish(resolve, data.model);
    }, { once: true });
    worker.addEventListener('error', () => finish(reject, new Error('Impossibile avviare l’analisi in background.')), { once: true });
    worker.postMessage(files);
  });
}

$('#folder').addEventListener('change', async event => {
  const selected = Array.from(event.target.files);
  event.target.value = '';
  if (!selected.length) return;
  const { id, signal } = beginImport();
  setActivity('Analisi della cartella…');
  const relative = file => file.webkitRelativePath.split('/').slice(1).join('/');
  const source = selected.filter(file => isSource(relative(file)));
  const eligible = [];
  let bytes = 0;
  for (const file of source) {
    if (file.size > 300_000 || eligible.length >= 250 || bytes + file.size > 5_000_000) continue;
    eligible.push(file);
    bytes += file.size;
  }
  if (!eligible.length) {
    setActivity('');
    toast('Nessun sorgente JavaScript, TypeScript o Svelte nella selezione.', { error: true, undo: () => $('#folder').click(), action: 'Scegli cartella' });
    return;
  }
  try {
    const files = (await Promise.all(eligible.map(async file => ({ path: relative(file), text: await file.text() }))))
      .filter(file => !file.path.startsWith('public/') || !/(?:license|copyright|generated|emscripten)/i.test(file.text.slice(0, 2600))
        || !/\.js$/i.test(file.path));
    if (id !== importId) return;
    if (!files.length) throw new Error('La selezione contiene solo script statici generati o di terze parti.');
    const analyzed = await analyzeFiles(files, signal);
    if (id !== importId) return;
    activeRepo = undefined;
    loadProject(selected[0].webkitRelativePath.split('/')[0], files, false, source.length - files.length, analyzed);
    toast('Cartella analizzata');
    if (selected.some(file => /\.rs$/i.test(relative(file).split('/').at(-1)) && !relative(file).split('/').includes('target'))) {
      $('#status').append(document.createTextNode(' · Sorgenti Rust esclusi da questa analisi'));
    }
  } catch (error) {
    if (id === importId) toast(error.message, { error: true, undo: () => $('#folder').click(), action: 'Scegli cartella' });
  } finally {
    if (id === importId) setActivity('');
  }
});

$('#demo').addEventListener('click', () => {
  importId++;
  repositoryRequest?.abort();
  activeRepo = undefined;
  setActivity('');
  loadProject('Prenotazione di posti', demo, true);
});
for (const control of document.querySelectorAll('[data-graph-mode]')) {
  control.addEventListener('click', () => {
    if (!model || control.dataset.graphMode === mode) return;
    mode = control.dataset.graphMode;
    updateModeControls();
    scope = undefined;
    const node = mode === 'specific' && selection.kind === 'concept' ? selection.parent : selection;
    open(node, selectedLine);
  });
}
$('#reset').addEventListener('click', scene.reset);
$('#zoom-out').addEventListener('click', () => scene.zoomBy(-1));
$('#zoom-in').addEventListener('click', () => scene.zoomBy(1));
$('#back-to-map').addEventListener('click', () => open(model.root));
$('#try-demo').addEventListener('click', () => $('#demo').click());
$('#open-folder').addEventListener('click', () => $('#folder').click());
$('#show-guide').addEventListener('click', () => showGuide(true));
$('#close-guide').addEventListener('click', () => {
  $('#guide').hidden = true;
  $('#show-guide').setAttribute('aria-expanded', 'false');
  $('#show-guide').focus();
});
$('#print').addEventListener('click', () => {
  renderReport();
  downloadGuidePdf($('#report'), 'Codice-in-chiaro-' + (operation?.route ?? operation?.title ?? name));
  toast('Download del PDF avviato');
});
for (const select of [$('#operation'), $('#guide-operation')]) select.addEventListener('change', () => selectOperation(select.value, true));
const repoField = $('#repo-url');
const githubDialog = $('#github');
function repoError(message) {
  const error = $('#github-error');
  error.textContent = message;
  error.hidden = !message;
  repoField.setAttribute('aria-invalid', String(Boolean(message)));
}
function openGitHub() { openDialog(githubDialog, repoField); }
$('#show-github').addEventListener('click', openGitHub);
repoField.addEventListener('input', () => repoError(''));
$('#repo-example').addEventListener('click', () => {
  $('#repo-url').value = repositoryExample;
  $('#github-form').requestSubmit();
});
$('#github-form').addEventListener('submit', async event => {
  event.preventDefault();
  let address;
  try { address = repositoryAddress(repoField.value); } catch (error) {
    repoError(error.message);
    repoField.focus();
    return;
  }
  repoError('');
  const url = repoField.value;
  const key = (address.owner + '/' + address.repo).toLowerCase();
  const { id, signal } = beginImport();
  const cached = repoCache.get(key);
  githubDialog.close();
  if (cached && activeRepo !== key) showRepository(key, cached);
  setActivity(cached ? 'Controllo aggiornamenti su GitHub…' : 'Download e analisi dei sorgenti…');
  try {
    const result = await readRepository(url, AbortSignal.any([signal, AbortSignal.timeout(30000)]), fetch, cached);
    if (id !== importId || cached?.sha === result.sha) return;
    const analyzed = await analyzeFiles(result.files, signal);
    if (id !== importId) return;
    const entry = { ...result, model: analyzed };
    repoCache.delete(key);
    if (repoCache.size >= 3) repoCache.delete(repoCache.keys().next().value);
    repoCache.set(key, entry);
    showRepository(key, entry, Boolean(cached));
    toast(cached ? 'Repository aggiornata' : 'Repository analizzata');
  } catch (error) {
    if (id !== importId) return;
    const reason = error.name === 'TimeoutError' || error instanceof TypeError
      ? 'GitHub non è raggiungibile. Puoi usare una copia locale.'
      : error.message;
    if (cached) toast('Aggiornamento non disponibile. Stai usando l’ultima copia aperta.', { error: true });
    else {
      repoError(reason);
      if (!$('#commands').open) openGitHub();
      else toast(reason, { error: true });
    }
  } finally {
    if (id === importId) setActivity('');
  }
});
function showRepository(key, entry, preserve = false) {
  activeRepo = key;
  loadProject(entry.name, entry.files, false, entry.omitted, entry.model, preserve);
  if (entry.truncated) $('#status').append(document.createTextNode(' · Elenco parziale dei sorgenti'));
}

installDialogs();
installTheme();
installCommandMenu(() => [
  { label: 'Importa da GitHub', shortcut: 'Alt G', key: 'g', run: openGitHub },
  { label: 'Apri cartella', shortcut: 'Alt O', key: 'o', run: () => $('#folder').click() },
  { label: 'Apri guida', run: () => showGuide(true) },
  { label: 'Esporta PDF', run: () => $('#print').click() },
  { label: 'Cambia tema', run: changeTheme },
  { label: 'Ripristina vista', run: scene.reset },
  { label: 'Torna alla panoramica', shortcut: 'Alt ←', key: 'arrowleft', run: () => {
    const parent = view.parent(selection, mode);
    if (parent) open(parent);
    else open(model.root);
  } },
  { label: 'Apri demo', run: () => $('#demo').click() },
  ...operations.map(item => ({ label: 'Operazione · ' + item.title, run: () => selectOperation(item.id, true) })),
].filter(command => model || command.key === 'g' || command.key === 'o' || command.label === 'Cambia tema'));
if (ts) loadProject('Prenotazione di posti', demo, true);
else {
  $('#status').textContent = 'Il parser TypeScript non è disponibile. Esegui npm install e ricarica la pagina.';
  $('#graph-skeleton').hidden = true;
  $('#inspector').replaceChildren(el('h2', 'Analisi non disponibile'), button('Ricarica pagina', () => location.reload()));
}
