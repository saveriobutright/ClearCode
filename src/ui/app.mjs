import { isEnglish, language, t } from '../i18n.mjs';
import { analyze } from '../analysis/analysis.mjs';
import { discoverOperations } from '../analysis/operations.mjs';
import { createScene } from '../graph/scene.mjs';
import { createGraphView } from '../graph/graph-view.mjs';
import { downloadGuidePdf } from '../guide/guide-pdf.mjs';
import { renderReport } from '../guide/report.mjs';
import { createProjectImporter } from '../import/project-importer.mjs';
import { recentProjects } from '../import/recent-projects.mjs';
import { booking } from './demo.mjs';
import { createJourney } from './booking-journey.mjs';
import { createConnectionsPanel } from './connections-panel.mjs';
import { installGraphFullscreen } from './graph-fullscreen.mjs';
import { installRevisionComparison, showImpact } from './project-insights.mjs';
import { installShortcutSettings, matchesShortcut } from './shortcuts.mjs';
import { $, button, el } from './dom.mjs';
import { renderDemoExercise } from './exercise-panel.mjs';
import { renderInspector } from './inspector.mjs';
import { changeTheme, installCommandMenu, installDialogs, openDialog, toast } from './interface.mjs';

if (document.readyState === 'loading') {
  await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
}
const ts = globalThis.ts;
const connections = createConnectionsPanel((node, line) => revealNode(node, line));
const scene = createScene($('#graph'), inspectFromMap, { selectEdge: connections.show });
const journey = createJourney();
const narrowWorkspace = matchMedia('(max-width: 740px)');
const compactExplorer = matchMedia('(max-width: 1050px)');
const explorer = $('#explorer');
explorer.open = !compactExplorer.matches;
compactExplorer.addEventListener('change', event => { explorer.open = !event.matches; });
let model, view, name, sample, scope, layout, selection, selectedLine;
let mode = 'general';
let linkMode = 'components';
let operations = [], operation;
let projectId, focusView, edgeReferences, searchEntries = [];

function nodeRef(node) {
  if (!node) return undefined;
  return { kind: node.kind, name: node.name, path: node.kind === 'concept' ? node.children[0]?.path : node.path, start: node.start };
}

function currentView() {
  return { mode, linkMode, operation: operation?.id, manual: operation?.id.startsWith('manual:') ? nodeRef(operation.evidence) : undefined,
    selection: nodeRef(selection), scope: nodeRef(scope), line: selectedLine,
    focus: focusView && { anchor: nodeRef(focusView.anchor), depth: focusView.depth } };
}

function refreshRecents() {
  return recentProjects.list().then(entries => {
    $('#recent-projects').hidden = !entries.length;
    $('#recent-list').replaceChildren(...entries.map(entry => {
      const row = el('div', undefined, 'recent-row');
      const openRecent = button(entry.title, () => importer.restore(() => recentProjects.read(entry.id)));
      openRecent.append(el('small', t(entry.source)));
      const forget = button('×', async () => {
        try {
          await recentProjects.remove(entry.id);
          if (projectId === entry.id) projectId = undefined;
          if (recentProjects.active() === entry.id) recentProjects.remember();
          await refreshRecents();
          ($('#recent-projects').hidden ? $('#open-project') : $('#recent-projects summary')).focus();
        } catch { toast(t('Impossibile rimuovere il progetto recente.'), { error: true }); }
      });
      forget.setAttribute('aria-label', t('Rimuovi dai recenti') + ': ' + entry.title);
      row.append(openRecent, forget);
      return row;
    }));
  }).catch(() => {});
}

function loadProject({ id, source, title, model: result, isDemo = false, omitted = 0, warnings = [], preserve = false, resume }) {
  const prior = resume ?? (preserve ? currentView() : undefined);
  projectId = id;
  focusView = undefined;
  model = result;
  name = title;
  sample = isDemo;
  operations = discoverOperations(model, sample);
  if (prior?.mode) mode = prior.mode;
  if (prior?.linkMode) linkMode = prior.linkMode;
  scope = undefined;
  const remap = old => {
    if (!old) return undefined;
    if (old.kind === 'root') return model.root;
    if (old.kind === 'concept') {
      const file = model.nodes.find(node => node.kind === 'file' && node.path === old.path);
      if (file) return view.parent(file, mode);
    }
    const matches = model.nodes.filter(node => node.kind === old.kind && node.name === old.name && node.path === old.path);
    return matches.find(node => node.start === old.start) ?? matches[0];
  };
  const manual = remap(prior?.manual);
  if (manual) operations.push(...discoverOperations(model, sample, manual));
  view = createGraphView(result, isDemo ? booking.concepts : new Map(), operations);
  operation = operations.find(item => item.id === prior?.operation)
    ?? (manual && operations.find(item => item.id.startsWith('manual:')));
  const callsBySource = new Map([...Map.groupBy(model.calls, call => call.from)]
    .map(([node, calls]) => [node, Map.groupBy(calls, call => call.line)]));
  edgeReferences = { imports: new Set(model.imports), callsBySource };
  searchEntries = model.nodes.filter(node => node.kind === 'file' || node.kind === 'function')
    .map(node => ({ label: node.name, detail: (node.kind === 'file' ? 'File' : t('Funzione')) + ' · ' + node.path
      + (node.kind === 'function' ? ':' + node.start : ''), keywords: view.titleFor(node, 'general'), run: () => revealNode(node, node.start) }));
  for (const control of document.querySelectorAll('.view-mode button')) control.setAttribute('aria-pressed', String(control.value === mode));
  updateOperationControls(true);
  $('#project').textContent = name;
  $('#scope').textContent = sample ? t('Progetto di esempio') : t('Progetto importato');
  renderProjectStatus(omitted, warnings);
  $('#graph-skeleton').hidden = true;
  const node = remap(prior?.selection);
  const context = remap(prior?.scope);
  if (node && context && (!prior.operation || operation)) {
    scope = context;
    const anchor = remap(prior.focus?.anchor);
    if (anchor) focusView = { anchor, depth: prior.focus.depth };
    setLayout();
    open(node, prior.line ? Math.min(prior.line, node.end ?? prior.line) : undefined, true);
  } else open(model.root);
  $('#demo-exercise').hidden = !sample;
  $('#show-exercise').hidden = !sample;
  renderDemoExercise(ts, sample);
  if (!$('#guide').hidden) updateGuide();
  if (!id) recentProjects.remember();
  else recentProjects.save({ id, source, title, model: result, omitted, warnings }, currentView())
    .then(() => {
      if (projectId === id) recentProjects.remember(id);
      return refreshRecents();
    }).catch(() => {
      if (projectId === id) toast(t('Il progetto è aperto, ma la copia locale non è stata salvata.'), { error: true });
    });
}

function renderProjectStatus(omitted, warnings) {
  const status = $('#status');
  const oldValues = new Map([...status.querySelectorAll('[data-stat]')].map(item => [item.dataset.stat, item.textContent]));
  const quantities = new Intl.NumberFormat(language);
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
    const label = count === 1 && singular ? singular : caption;
    status.append(number, ' ' + (isEnglish && label === 'file' && count !== 1 ? 'files' : t(label)));
  }
  if (model.warnings.length) status.append(' · ' + t('Script Svelte non leggibili') + ': ' + model.warnings.join(', '));
  if (warnings.length) status.append(' · ' + warnings.join(' · '));
  if (omitted) status.append(' · ' + quantities.format(omitted) + ' ' + t('file esclusi (generati o oltre i limiti)'));
}

function inspectFromMap(node) {
  if (journey.pickEmbedded(node)) return;
  inspect(node);
  fullscreen.showDetails();
  const panel = $('#inspector');
  if (narrowWorkspace.matches) panel.scrollIntoView({ block: 'start' });
}

function inspect(node) {
  open(node, undefined, true);
}

function setLayout() {
  journey.stopEmbedded(false);
  layout = focusView ? view.neighborhood(focusView.anchor, focusView.depth, mode, operation)
    : view.layout(scope, mode, operation, linkMode);
  scene.set(layout);
  connections.set(layout, node => view.titleFor(node, mode, operation), edgeReferences);
  $('#focus-controls').hidden = !focusView;
  if (focusView) {
    $('#focus-status').textContent = view.titleFor(focusView.anchor, mode, operation) + ' · ' + t('Livello') + ' ' + focusView.depth;
    $('#focus-expand').disabled = !layout.canExpand;
  }
}

function revealNode(node, line) {
  const changedOperation = Boolean(operation);
  operation = undefined;
  focusView = undefined;
  mode = 'specific';
  document.querySelectorAll('.view-mode button').forEach(control => control.setAttribute('aria-pressed', String(control.value === mode)));
  if (changedOperation) updateOperationControls();
  scope = view.parent(node, mode) ?? model.root;
  setLayout();
  open(node, line, true);
  scene.center(node);
  if (!$('#guide').hidden) updateGuide();
  (narrowWorkspace.matches ? $('#inspector') : $('#graph')).focus({ preventScroll: !narrowWorkspace.matches });
}

function focusOn(node) {
  focusView = { anchor: node, depth: 1 };
  setLayout();
  open(node, selectedLine, true);
  $('#focus-exit').focus({ preventScroll: true });
}

function open(node, line, keepScope = false) {
  selection = node;
  selectedLine = line;
  const nextScope = operation ? model.root : node.kind === 'function' && !node.children.length ? view.parent(node, mode) : node;
  if (!keepScope && (nextScope !== scope || focusView)) {
    focusView = undefined;
    scope = nextScope;
    setLayout();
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
  const nodes = $('#nodes');
  const wasFocused = nodes.contains(document.activeElement);
  nodes.replaceChildren(...layout.nodes.map(item => {
    const control = button(layout.labels?.get(item) ?? item.label ?? item.name, () => inspectFromMap(item));
    control.dataset.kind = item.kind;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const symbol = document.createElementNS(icon.namespaceURI, 'use');
    symbol.setAttribute('href', '#icon-' + (item.kind === 'file' ? 'file' : item.kind === 'function' ? 'code' : 'graph'));
    icon.setAttribute('class', 'ui-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.append(symbol);
    control.prepend(icon);
    if (item === node) control.setAttribute('aria-current', 'true');
    return control;
  }));
  if (wasFocused) nodes.querySelector('[aria-current=true]')?.focus({ preventScroll: true });
  const inspector = $('#inspector');
  inspector.toggleAttribute('data-overview', node === model.root && !operation);
  renderInspector(inspector, node, line, {
    model, view, operation, mode, sample, ts, open, inspect, renderTrace, showGuide, followFrom,
    children: scope === node ? layout.nodes : node.children.length ? view.layout(node, mode, operation, linkMode).nodes : [],
    inScope: scope === node,
  });
  if (node.kind !== 'root') {
    const focus = button(t('Metti a fuoco'), () => focusOn(node));
    if (node === focusView?.anchor) focus.disabled = true;
    inspector.querySelector('h2').after(focus);
    if (node.kind === 'function') focus.after(button(t('Analisi d’impatto'), () => openImpact(node)));
  }
  if (projectId) recentProjects.update(projectId, currentView());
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
  const control = button(sample ? t('Segui una prenotazione') : t('Segui il percorso'), () => startJourney(current));
  control.classList.add('primary');
  control.setAttribute('aria-haspopup', 'dialog');
  panel.append(control);
}

function updateOperationControls(rebuild = false) {
  for (const select of [$('#operation'), $('#guide-operation')]) {
    if (rebuild) {
      const overview = el('option', t('Tutte le operazioni'));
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
  fullscreen.refresh(rebuild);
}

function selectOperation(id, withUndo = false) {
  const previous = operation?.id ?? '';
  if (previous === id) return;
  operation = operations.find(item => item.id === id);
  if (withUndo) {
    const project = model;
    toast(operation?.title ?? t('Panoramica ripristinata'), { undo: () => {
      if (model === project && (operation?.id ?? '') === id) selectOperation(previous);
    } });
  }
  updateOperationControls();
  focusView = undefined;
  scope = undefined;
  open(model.root);
  if (!$('#guide').hidden) updateGuide();
}

async function showGuide() {
  await fullscreen.exit();
  $('#workspace-resources').open = true;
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
$('#project-sources').addEventListener('click', event => {
  if (event.target.closest('button')) $('#project-sources').hidePopover();
}, { capture: true });
function openDemo() {
  importer.cancel();
  const model = analyze(ts, booking.files);
  if (isEnglish) {
    const labels = { interface: 'Interface', services: 'Services', data: 'Data' };
    model.root.name = 'Project';
    for (const area of model.root.children) area.label = labels[area.name] ?? area.label;
  }
  loadProject({ title: t('Prenotazione di posti'), model, isDemo: true });
}
$('#demo').addEventListener('click', openDemo);
const settings = $('#graph-settings');
const settingsHome = settings.parentElement;
const settingsLayer = $('#immersive-settings-layer');
const settingsForm = $('#graph-settings-form');
const confirmation = $('#graph-settings-confirm');
const detail = $('#graph-detail');
const links = $('#graph-links');
let draftAppearance, afterSettings;
let inertBehindSettings = [];
const modes = document.querySelectorAll('.view-mode button');
for (const control of modes) control.addEventListener('click', () => changeView(control.value, linkMode));
$('#edit-view').addEventListener('click', () => {
  if (!model) return;
  detail.value = mode;
  links.value = linkMode;
  openDialog(settings, detail);
});
function applySettings() {
  if (draftAppearance) {
    appearance = draftAppearance;
    saveAppearance();
  }
  changeView(detail.value, links.value);
  settings.close();
}
function dismissSettings(next = afterSettings) {
  afterSettings = next;
  const dirty = draftAppearance && (detail.value !== mode || links.value !== linkMode ||
    Object.keys(appearanceInputs).some(key => draftAppearance[key] !== appearance[key]));
  if (!dirty) {
    settings.close();
    return;
  }
  settingsForm.hidden = true;
  confirmation.hidden = false;
  $('#graph-settings-continue').focus();
}
settings.addEventListener('cancel', event => {
  if (!draftAppearance) return;
  event.preventDefault();
  dismissSettings();
});
settingsLayer.addEventListener('click', event => {
  if (event.target === settingsLayer) dismissSettings();
});
settings.addEventListener('keydown', event => {
  if (!draftAppearance) return;
  if (event.key === 'Escape' && !event.target.matches('select:open')) {
    event.preventDefault();
    dismissSettings();
  }
  if (event.key !== 'Tab') return;
  const controls = [...settings.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled)')]
    .filter(control => control.getClientRects().length);
  const boundary = event.shiftKey ? controls.at(0) : controls.at(-1);
  if (document.activeElement === boundary) {
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls.at(0)).focus();
  }
});
$('#cancel-view').addEventListener('click', () => settings.requestClose());
$('#graph-settings-discard').addEventListener('click', () => settings.close());
$('#graph-settings-save').addEventListener('click', applySettings);
$('#graph-settings-continue').addEventListener('click', () => {
  afterSettings = undefined;
  confirmation.hidden = true;
  settingsForm.hidden = false;
  detail.focus();
});
settingsForm.addEventListener('submit', event => {
  event.preventDefault();
  applySettings();
});
function changeView(nextMode, nextLinks) {
  if (!model || (mode === nextMode && linkMode === nextLinks)) return;
  mode = nextMode;
  linkMode = nextLinks;
  for (const control of modes) control.setAttribute('aria-pressed', String(control.value === mode));
  if (mode === 'specific' && scope.kind === 'concept') scope = scope.parent;
  const node = mode === 'specific' && selection.kind === 'concept' ? selection.parent : selection;
  setLayout();
  open(node, selectedLine, true);
  if (!$('#guide').hidden) updateGuide();
}

const appearanceDialog = $('#graph-appearance');
const appearanceHome = appearanceDialog.parentElement;
const appearanceFields = $('.appearance-fields');
const resetAppearance = $('#reset-appearance');
const immersiveAppearance = $('#immersive-appearance');
const appearanceKey = 'clearcode.graph-appearance';
const appearanceInputs = { region: $('#region-shape'), node: $('#node-shape'), nodeColor: $('#node-color'), edgeColor: $('#edge-color') };
let savedAppearance;
try { savedAppearance = JSON.parse(localStorage.getItem(appearanceKey)); } catch {}
let appearance = {
  region: savedAppearance?.region === 'box' ? 'box' : 'sphere',
  node: savedAppearance?.node === 'cube' ? 'cube' : 'sphere',
  nodeColor: /^#[0-9a-f]{6}$/i.test(savedAppearance?.nodeColor) ? savedAppearance.nodeColor : undefined,
  edgeColor: /^#[0-9a-f]{6}$/i.test(savedAppearance?.edgeColor) ? savedAppearance.edgeColor : undefined,
};
function updateAppearance() {
  scene.setAppearance(appearance);
  journey.setAppearance(appearance);
  const root = document.documentElement;
  root.toggleAttribute('data-custom-edges', Boolean(appearance.edgeColor));
  if (appearance.edgeColor) root.style.setProperty('--custom-graph-edge', appearance.edgeColor);
  else root.style.removeProperty('--custom-graph-edge');
}
function reflectAppearance() {
  const style = getComputedStyle(document.documentElement);
  for (const [key, input] of Object.entries(appearanceInputs)) {
    const token = key === 'nodeColor' ? '--graph-node' : '--graph-edge';
    input.value = (draftAppearance ?? appearance)[key] ?? style.getPropertyValue(token).trim();
  }
}
function saveAppearance() {
  try { localStorage.setItem(appearanceKey, JSON.stringify(appearance)); } catch {}
  updateAppearance();
}
for (const [key, input] of Object.entries(appearanceInputs)) {
  input.addEventListener('input', () => {
    if (draftAppearance) draftAppearance[key] = input.value;
    else {
      appearance = { ...appearance, [key]: input.value };
      saveAppearance();
    }
  });
}
for (const id of ['#graph-appearance-trigger', '#journey-appearance-trigger']) {
  const trigger = $(id);
  trigger.addEventListener('click', () => {
    if (fullscreen.active()) $('.workspace').append(appearanceDialog);
    const { bottom, right } = trigger.getBoundingClientRect();
    appearanceDialog.style.setProperty('--appearance-top', Math.min(bottom + 8, Math.max(12, innerHeight - 335)) + 'px');
    appearanceDialog.style.setProperty('--appearance-left', Math.max(12, right - 390) + 'px');
    reflectAppearance();
    openDialog(appearanceDialog, appearanceInputs.region);
  });
}
appearanceDialog.addEventListener('close', () => {
  if (appearanceDialog.parentElement !== appearanceHome) appearanceHome.append(appearanceDialog);
});
resetAppearance.addEventListener('click', () => {
  const defaults = { region: 'sphere', node: 'sphere' };
  if (draftAppearance) draftAppearance = defaults;
  else {
    appearance = defaults;
    saveAppearance();
  }
  reflectAppearance();
});
updateAppearance();
const fullscreen = installGraphFullscreen({
  getOperations: () => operations,
  follow: current => {
    selectOperation(current.id);
    startJourney(current);
  },
  onExit: () => journey.stopEmbedded(),
  openSettings: () => {
    if (!model) return;
    draftAppearance = { ...appearance };
    inertBehindSettings = [...settingsLayer.parentElement.children].filter(element => element !== settingsLayer && !element.inert);
    for (const element of inertBehindSettings) element.inert = true;
    settingsLayer.append(settings);
    settingsLayer.hidden = false;
    settings.setAttribute('aria-modal', 'true');
    immersiveAppearance.hidden = false;
    immersiveAppearance.append(appearanceFields, resetAppearance);
    reflectAppearance();
    detail.value = mode;
    links.value = linkMode;
    settings.show();
    detail.focus({ preventScroll: true });
  },
});
settings.addEventListener('close', () => {
  if (draftAppearance) {
    draftAppearance = undefined;
    confirmation.hidden = true;
    settingsForm.hidden = false;
    appearanceDialog.append(appearanceFields, resetAppearance);
    immersiveAppearance.hidden = true;
    settingsHome.append(settings);
    settings.removeAttribute('aria-modal');
    settingsLayer.hidden = true;
    for (const element of inertBehindSettings) element.inert = false;
    inertBehindSettings = [];
    if (fullscreen.active()) $('#immersive-settings').focus({ preventScroll: true });
  }
  const next = afterSettings;
  afterSettings = undefined;
  next?.();
});
function startJourney(current) {
  let inline;
  if (fullscreen.active()) {
    fullscreen.hideOperations();
    inline = {
      scene, canvas: $('#graph'), host: $('#embedded-journey'),
      onClose: () => {
        setLayout();
        scene.focus(selection);
        $('#graph').focus({ preventScroll: true });
      },
    };
  }
  journey.open(model, view, current, mode, operations, inline);
}
$('#reset').addEventListener('click', scene.reset);
$('#zoom-out').addEventListener('click', () => scene.zoomBy(-1));
$('#zoom-in').addEventListener('click', () => scene.zoomBy(1));
$('#back-to-map').addEventListener('click', () => open(model.root));
$('#focus-expand').addEventListener('click', () => {
  if (!focusView || !layout.canExpand) return;
  focusView.depth++;
  setLayout();
  open(selection, selectedLine, true);
  if (!layout.canExpand) $('#focus-exit').focus({ preventScroll: true });
});
$('#focus-exit').addEventListener('click', () => {
  const { anchor } = focusView;
  focusView = undefined;
  setLayout();
  open(layout.nodes.includes(anchor) ? anchor : scope, undefined, true);
  $('#graph').focus({ preventScroll: true });
});
$('#try-demo').addEventListener('click', () => $('#demo').click());
$('#show-guide').addEventListener('click', showGuide);
$('#show-exercise').addEventListener('click', async () => {
  await fullscreen.exit();
  const exercise = $('#demo-exercise');
  exercise.open = true;
  exercise.querySelector('summary').focus();
});
$('#close-guide').addEventListener('click', () => {
  $('#guide').hidden = true;
  $('#show-guide').setAttribute('aria-expanded', 'false');
  $('#show-guide').focus();
});
$('#print').addEventListener('click', () => {
  if ($('#guide').hidden) updateGuide();
  downloadGuidePdf($('#report'), (isEnglish ? 'ClearCode-' : 'Codice-in-chiaro-') + (operation?.route ?? operation?.title ?? name));
  toast(t('Download del PDF avviato'));
});
for (const select of [$('#operation'), $('#guide-operation')]) select.addEventListener('change', () => selectOperation(select.value, true));

async function openImpact(node) {
  await fullscreen.exit();
  showImpact(model, node, operations, revealNode, startJourney);
}
const compareRevisions = installRevisionComparison();
installDialogs();
const showShortcuts = installShortcutSettings();
$('#open-shortcuts').addEventListener('click', () => dismissSettings(showShortcuts));
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || $('dialog[open], :popover-open') ||
      event.target.closest('input, textarea, select, button, summary, a, [contenteditable]')) return;
  if (matchesShortcut(event, 'center')) {
    event.preventDefault();
    scene.recenter();
  }
});
installCommandMenu(query => [
  { label: t('Confronta revisioni'), run: async () => { await fullscreen.exit(); compareRevisions(); } },
  ...(selection?.kind === 'function' ? [{ label: t('Analisi d’impatto'), run: () => openImpact(selection) }] : []),
  { label: t('Importa da GitHub'), key: 'github', run: importer.openGitHub },
  { label: t('Apri cartella'), key: 'folder', run: () => $('#folder').click() },
  { label: t('Apri guida'), run: () => showGuide() },
  { label: t('Esporta PDF'), run: () => $('#print').click() },
  { label: t('Cambia tema'), run: changeTheme },
  { label: t('Ripristina vista'), run: scene.reset },
  { label: t('Centra il grafo'), run: scene.recenter },
  { label: t('Scorciatoie da tastiera'), run: showShortcuts },
  { label: t('Torna alla panoramica'), key: 'overview', run: () => {
    const parent = view.parent(selection, mode);
    open(parent ?? model.root);
  } },
  { label: t('Apri demo'), run: () => $('#demo').click() },
  ...operations.map(item => ({ label: t('Operazione') + ' · ' + item.title, run: () => selectOperation(item.id, true) })),
  ...(query ? searchEntries : []),
].filter(command => model || command.key === 'github' || command.key === 'folder' || command.label === t('Cambia tema')));
if (ts) {
  const active = recentProjects.active();
  const openingProject = new URLSearchParams(location.search).has('open');
  const restored = active && !openingProject && await importer.restore(() => recentProjects.read(active));
  if (!restored) openDemo();
  refreshRecents();
  if (openingProject) {
    history.replaceState(null, '', '/workspace');
    $('#open-project').focus({ preventScroll: true });
    $('#open-project').click();
  }
}
else {
  $('#status').textContent = t('Il parser TypeScript non è disponibile. Esegui npm install e ricarica la pagina.');
  $('#graph-skeleton').hidden = true;
  $('#inspector').replaceChildren(el('h2', t('Analisi non disponibile')), button(t('Ricarica pagina'), () => location.reload()));
}
