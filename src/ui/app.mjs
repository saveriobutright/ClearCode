import { analyze } from '../analysis/analysis.mjs';
import { discoverOperations } from '../analysis/operations.mjs';
import { createScene } from '../graph/scene.mjs';
import { createGraphView } from '../graph/graph-view.mjs';
import { downloadGuidePdf } from '../guide/guide-pdf.mjs';
import { renderReport } from '../guide/report.mjs';
import { createProjectImporter } from '../import/project-importer.mjs';
import { demo, demoConcepts, steps } from './demo.mjs';
import { $, button, el } from './dom.mjs';
import { renderDemoExercise } from './exercise-panel.mjs';
import { renderInspector } from './inspector.mjs';
import { changeTheme, installCommandMenu, installDialogs, installTheme, toast } from './interface.mjs';

if (document.readyState === 'loading') {
  await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}
const ts = globalThis.ts;
const scene = createScene($('#graph'), inspectFromMap);
let model, view, name, sample, scope, layout, selection, selectedLine, traceIndex;
let mode = 'general';
let operations = [], operation;

function loadProject({ title, model: result, isDemo = false, omitted = 0, warnings = [], preserve = false }) {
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
  renderProjectStatus(omitted, warnings);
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
  renderDemoExercise(ts, sample);
  if (!$('#guide').hidden) updateGuide();
}

function renderProjectStatus(omitted, warnings) {
  const status = $('#status');
  const oldValues = new Map([...status.querySelectorAll('[data-stat]')].map(item => [item.dataset.stat, item.textContent]));
  const quantities = new Intl.NumberFormat('it');
  const figures = [
    [model.files.size, 'file'],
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
  if (warnings.length) status.append(' · ' + warnings.join(' · '));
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
  renderInspector($('#inspector'), node, line, {
    model, operation, mode, sample, ts, open, inspect, renderTrace, showGuide,
    children: scope === node ? layout.nodes : node.children.length ? view.layout(node, mode, operation).nodes : [],
    inScope: scope === node,
  });
}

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
  if (!$('#guide').hidden) updateGuide();
}

function showGuide() {
  $('#guide').hidden = false;
  $('#show-guide').setAttribute('aria-expanded', 'true');
  updateGuide();
  $('#guide').scrollIntoView({ block: 'start' });
}

function jumpFromGuide(node, line) {
  open(node, line);
  $('.workspace').scrollIntoView({ block: 'start' });
}

function updateGuide() {
  renderReport($('#report'), { model, view, mode, name, sample, operation, operations, selectOperation, jumpFromGuide, status: $('#status').textContent });
}

const importer = createProjectImporter(loadProject);
function openDemo() {
  importer.cancel();
  loadProject({ title: 'Prenotazione di posti', model: analyze(ts, demo), isDemo: true });
}
$('#demo').addEventListener('click', openDemo);
for (const control of document.querySelectorAll('[data-graph-mode]')) {
  control.addEventListener('click', () => {
    if (!model || control.dataset.graphMode === mode) return;
    mode = control.dataset.graphMode;
    updateModeControls();
    scope = undefined;
    const node = mode === 'specific' && selection.kind === 'concept' ? selection.parent : selection;
    open(node, selectedLine);
    if (!$('#guide').hidden) updateGuide();
  });
}
$('#reset').addEventListener('click', scene.reset);
$('#zoom-out').addEventListener('click', () => scene.zoomBy(-1));
$('#zoom-in').addEventListener('click', () => scene.zoomBy(1));
$('#back-to-map').addEventListener('click', () => open(model.root));
$('#try-demo').addEventListener('click', () => $('#demo').click());
$('#show-guide').addEventListener('click', showGuide);
$('#close-guide').addEventListener('click', () => {
  $('#guide').hidden = true;
  $('#show-guide').setAttribute('aria-expanded', 'false');
  $('#show-guide').focus();
});
$('#print').addEventListener('click', () => {
  if ($('#guide').hidden) updateGuide();
  downloadGuidePdf($('#report'), 'Codice-in-chiaro-' + (operation?.route ?? operation?.title ?? name));
  toast('Download del PDF avviato');
});
for (const select of [$('#operation'), $('#guide-operation')]) select.addEventListener('change', () => selectOperation(select.value, true));

installDialogs();
installTheme();
installCommandMenu(() => [
  { label: 'Importa da GitHub', shortcut: 'Alt G', key: 'g', run: importer.openGitHub },
  { label: 'Apri cartella', shortcut: 'Alt O', key: 'o', run: () => $('#folder').click() },
  { label: 'Apri guida', run: () => showGuide() },
  { label: 'Esporta PDF', run: () => $('#print').click() },
  { label: 'Cambia tema', run: changeTheme },
  { label: 'Ripristina vista', run: scene.reset },
  { label: 'Torna alla panoramica', shortcut: 'Alt ←', key: 'arrowleft', run: () => {
    const parent = view.parent(selection, mode);
    open(parent ?? model.root);
  } },
  { label: 'Apri demo', run: () => $('#demo').click() },
  ...operations.map(item => ({ label: 'Operazione · ' + item.title, run: () => selectOperation(item.id, true) })),
].filter(command => model || command.key === 'g' || command.key === 'o' || command.label === 'Cambia tema'));
if (ts) openDemo();
else {
  $('#status').textContent = 'Il parser TypeScript non è disponibile. Esegui npm install e ricarica la pagina.';
  $('#graph-skeleton').hidden = true;
  $('#inspector').replaceChildren(el('h2', 'Analisi non disponibile'), button('Ricarica pagina', () => location.reload()));
}
