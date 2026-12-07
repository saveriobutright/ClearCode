import { t } from '../i18n.mjs';
import { createScene } from '../graph/scene.mjs';
import { discoverOperations, fileOf } from '../analysis/operations.mjs';
import { journeyPaths, relatedJourneys } from './journey-paths.mjs';
import { $, button, el } from './dom.mjs';

export function createJourney() {
  const dialog = $('#journey');
  const previous = $('#journey-prev');
  const next = $('#journey-next');
  const back = $('#journey-back');
  const related = $('#journey-related');
  const variant = $('#journey-variant');
  const journeyCanvas = $('#journey-graph');
  const header = $('.journey-header');
  const panel = $('.journey-panel');
  function pick(node) {
    if (sequence[index]?.node === node) return;
    const target = sequence.findIndex(step => step.node === node);
    if (target >= 0) showStep(target);
  }
  const modalScene = createScene(journeyCanvas, pick, { overviewZoom: .9 });
  let scene = modalScene, canvas = journeyCanvas, embedded;
  let sequence = [], index, model, graph, variants, outcome, mode, current, operations;
  const history = [];
  const nodeLabel = node => node?.label ?? node?.name;
  const sameEdge = (a, b) => a.from === b.from && a.to === b.to && a.phase === b.phase;

  function showStep(requested) {
    const { node, source, line, action, edges, fullSource } = sequence[requested];
    const opening = index === undefined;
    const forward = requested === index + 1;
    const backward = requested === index - 1;
    const traversed = forward ? sequence[index].edges.map(edge => edge.to)
      : backward ? edges.map(edge => edge.from).reverse() : [];
    index = requested;
    const revealed = sequence.slice(0, index).flatMap(step => step.edges);
    const visible = [];
    for (const edge of [...revealed, ...edges]) if (!visible.some(previous => sameEdge(previous, edge))) visible.push(edge);
    canvas.setAttribute('aria-description', visible.length + ' ' + t(visible.length === 1 ? 'collegamento mostrato' : 'collegamenti mostrati'));
    $('#journey-progress').textContent = t('Passo') + ' ' + (index + 1) + ' ' + t('di') + ' ' + sequence.length;
    $('#journey-action').textContent = action;
    const area = fileOf(node)?.parent ?? node;
    $('#journey-location').textContent = mode === 'specific' && area !== node
      ? nodeLabel(area) + ' · ' + nodeLabel(node) : (area ? graph.titleFor(area, mode) : '');
    const chain = mode === 'specific' && edges.length ? [edges[0].from, ...edges.map(edge => edge.to)].map(nodeLabel).join(' → ') : '';
    const result = index === sequence.length - 1 && outcome;
    $('#journey-link').textContent = [chain && t('Collegamento') + ' · ' + chain, result && t('Esito') + ' · ' + outcome].filter(Boolean).join(' | ');
    const destinations = relatedJourneys(model, current, edges);
    related.replaceChildren(...destinations.map((target, targetIndex) => button(
      destinations.length > 1 ? target.label + ' ' + (targetIndex + 1) : target.label, () => follow(target, targetIndex))));
    related.hidden = !related.children.length;
    renderSource(source, line, fullSource);
    previous.disabled = index === 0;
    next.disabled = index === sequence.length - 1;
    if (document.activeElement === next && next.disabled) previous.focus();
    if (document.activeElement === previous && previous.disabled) next.focus();
    if (traversed.at(-1) !== node) traversed.push(node);
    scene.travel(traversed.filter(Boolean), visible, edges, { opening, revealed });
  }

  function renderSource(source, line, fullSource) {
    const text = model.files.get(source?.path);
    const code = $('#journey-code');
    code.hidden = text === undefined;
    $('#journey-file').textContent = text === undefined ? '' : source.path + ' · ' + t('riga') + ' ' + (line ?? source.start);
    if (text === undefined) { code.replaceChildren(); return; }
    line ??= source.start;
    const lines = text.split(/\r?\n/);
    const first = fullSource ? source.start : Math.max(1, Math.min(source.start, line), line - 2);
    const last = fullSource ? Math.min(lines.length, source.end, first + 99) : Math.min(lines.length, Math.max(source.end, line), line + 2);
    code.replaceChildren(...lines.slice(first - 1, last).map((text, offset) => {
      const number = first + offset;
      const marker = el('span', String(number), 'line');
      marker.setAttribute('aria-hidden', 'true');
      const row = el('span', undefined, 'journey-code-line' + (line === number ? ' highlight' : ''));
      row.append(marker, text);
      return row;
    }));
    code.scrollTop = code.scrollLeft = 0;
  }

  function selectVariant(step = 0) {
    ({ steps: sequence, outcome } = variants[Number(variant.value)]);
    index = undefined;
    showStep(step);
  }

  function showOperation(operation, selectedVariant = 0, step = 0) {
    current = operation;
    variants = journeyPaths(model, operation);
    $('#journey-title').textContent = operation.id === 'booking' ? t('Percorso di una prenotazione') : operation.title;
    $('#journey-variant-field').hidden = variants.length < 2;
    variant.replaceChildren(...variants.map(({ label }, i) => {
      const option = el('option', label);
      option.value = i;
      return option;
    }));
    variant.value = selectedVariant;
    back.hidden = !history.length;
    scene.set(graph.layout(model.root, mode, operation, 'components'), { showLinks: false });
    selectVariant(step);
  }

  function follow({ node, title, narrative }, targetIndex) {
    const destination = operations.find(operation => operation !== current && operation.evidence === node);
    const [manual] = destination ? [] : discoverOperations(model, false, node);
    history.push({ operation: current, selectedVariant: Number(variant.value), step: index, targetIndex });
    showOperation(destination ?? { ...manual, title: title ?? (mode === 'specific' ? manual.title : t('Dettaglio del passaggio')),
      entryNarrative: narrative });
    $('#journey-title').focus();
  }

  variant.addEventListener('change', () => selectVariant());
  back.addEventListener('click', () => {
    const { operation, selectedVariant, step, targetIndex } = history.pop();
    showOperation(operation, selectedVariant, step);
    (related.children[targetIndex] ?? $('#journey-title')).focus();
  });
  previous.addEventListener('click', () => showStep(index - 1));
  next.addEventListener('click', () => showStep(index + 1));
  function stopEmbedded(restore = true) {
    if (!embedded) return;
    const { host, onClose } = embedded;
    embedded = undefined;
    scene.stopGuide();
    canvas.removeAttribute('aria-description');
    scene = modalScene;
    canvas = journeyCanvas;
    host.hidden = true;
    dialog.append(header, panel);
    if (restore) onClose();
  }
  $('#journey-close').addEventListener('click', () => embedded ? stopEmbedded() : dialog.close());
  $('#journey-overview').addEventListener('click', () => scene.reset());
  $('#journey-zoom-out').addEventListener('click', () => scene.zoomBy(-1));
  $('#journey-zoom-in').addEventListener('click', () => scene.zoomBy(1));
  dialog.addEventListener('close', modalScene.stopGuide);
  return {
    setAppearance: modalScene.setAppearance,
    stopEmbedded,
    pickEmbedded(node) {
      if (!embedded) return false;
      pick(node);
      return true;
    },
    open(project, projectGraph, operation, detailMode, projectOperations, inline) {
      stopEmbedded(false);
      model = project;
      graph = projectGraph;
      mode = detailMode;
      operations = projectOperations;
      history.length = 0;
      if (inline) {
        embedded = inline;
        scene = inline.scene;
        canvas = inline.canvas;
        inline.host.hidden = false;
        inline.host.append(header, panel);
      } else dialog.showModal();
      showOperation(operation);
      if (inline) $('#journey-title').focus({ preventScroll: true });
    },
  };
}
