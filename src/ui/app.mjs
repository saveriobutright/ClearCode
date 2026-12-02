import { analyze } from '../analysis/analysis.mjs';
import { discoverOperations } from '../analysis/operations.mjs';
import { createScene } from '../graph/scene.mjs';
import { createGraphView } from '../graph/graph-view.mjs';
import { downloadGuidePdf } from '../guide/guide-pdf.mjs';
import { renderReport } from '../guide/report.mjs';
import { createProjectImporter } from '../import/project-importer.mjs';
import { demo, demoConcepts } from './demo.mjs';
import { createJourney } from './booking-journey.mjs';
import { $, button, el } from './dom.mjs';
import { renderDemoExercise } from './exercise-panel.mjs';
import { renderInspector } from './inspector.mjs';
import { changeTheme, installCommandMenu, installDialogs, installTheme, openDialog, toast } from './interface.mjs';

if (document.readyState === 'loading') {
  await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}
const ts = globalThis.ts;
const scene = createScene($('#graph'), inspectFromMap);
const journey = createJourney();
let model, view, name, sample, scope, layout, selection, selectedLine;
let mode = 'general';
let linkMode = 'components';
let operations = [], operation;

function loadProject({ title, model: result, isDemo = false, omitted = 0, warnings = [], preserve = false }) {
  const previous = preserve ? operation?.id : undefined;
  const previousNode = preserve ? selection : undefined;
  const previousScope = preserve ? scope : undefined;
  const previousLine = preserve ? selectedLine : undefined;
  model = result;
  name = title;
  sample = isDemo;
  operations = discoverOperations(model, sample);
  view = createGraphView(result, isDemo ? demoConcepts : new Map(), operations);
  operation = operations.find(item => item.id === previous);
  updateOperationControls(true);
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
    layout = view.layout(scope, mode, operation, linkMode);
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
  const nextScope = operation ? model.root : node.kind === 'function' && !node.children.length ? view.parent(node, mode) : node;
  if (!keepScope && nextScope !== scope) {
    scope = nextScope;
    layout = view.layout(scope, mode, operation, linkMode);
    scene.set(layout);
  }
  scene.focus(node);
  $('#graph-empty').hidden = layout.nodes.length > 0;
  const hierarchy = [];
  for (let item = node; item; item = view.parent(item, mode)) {
    const title = view.titleFor(item, mode, operation);
    if (mode !== 'general' || hierarchy[0]?.title !== title) hierarchy.unshift({ item, title });
  }
  $('#crumbs').replaceChildren(...hierarchy.flatMap(({ item, title }, index) => [
    ...(index ? [el('span', '›', 'muted')] : []), button(title, () => item === model.root ? open(item) : inspect(item)),
  ]));
  $('#nodes').replaceChildren(...layout.nodes.map(item => {
    const control = button(layout.labels?.get(item) ?? item.label ?? item.name, () => inspectFromMap(item));
    if (item === node) control.setAttribute('aria-current', 'true');
    return control;
  }));
  renderInspector($('#inspector'), node, line, {
    model, view, operation, mode, sample, ts, open, inspect, renderTrace, showGuide, followFrom,
    children: scope === node ? layout.nodes : node.children.length ? view.layout(node, mode, operation, linkMode).nodes : [],
    inScope: scope === node,
  });
}

function followFrom(node) {
  const [manual] = discoverOperations(model, sample, node);
  if (operation?.id === manual.id) return;
  operations = operations.filter(item => !item.id.startsWith('manual:'));
  operations.push(manual);
  updateOperationControls(true);
  selectOperation(manual.id);
  open(node, node.start);
}

function renderTrace(panel) {
  const current = sample ? operations.find(item => item.id === 'booking') : operation;
  if (!current) return;
  const control = button(sample ? 'Segui una prenotazione' : 'Segui il percorso', () => journey.open(model, view, current, mode, operations));
  control.setAttribute('aria-haspopup', 'dialog');
  panel.append(control);
}

function updateOperationControls(rebuild = false) {
  for (const select of [$('#operation'), $('#guide-operation')]) {
    if (rebuild) {
      const overview = el('option', 'Tutte le operazioni');
      overview.value = '';
      select.replaceChildren(overview, ...operations.map(item => {
        const option = el('option', item.title);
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
const settings = $('#graph-settings');
const detail = $('#graph-detail');
const links = $('#graph-links');
$('#edit-view').addEventListener('click', () => {
  if (!model) return;
  detail.value = mode;
  links.value = linkMode;
  openDialog(settings, detail);
});
$('#cancel-view').addEventListener('click', () => settings.close());
$('#graph-settings-form').addEventListener('submit', event => {
  event.preventDefault();
  settings.close();
  if (mode === detail.value && linkMode === links.value) return;
  mode = detail.value;
  linkMode = links.value;
  if (mode === 'specific' && scope.kind === 'concept') scope = scope.parent;
  const node = mode === 'specific' && selection.kind === 'concept' ? selection.parent : selection;
  layout = view.layout(scope, mode, operation, linkMode);
  scene.set(layout);
  open(node, selectedLine, true);
  if (!$('#guide').hidden) updateGuide();
});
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
