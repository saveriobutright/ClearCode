import { analyzeImpact, compareProjects } from '../analysis/project-insights.mjs';
import { analyzeFiles } from '../import/analyze-files.mjs';
import { isSource, selectProjectConfigs, withinSourceLimits } from '../import/source-files.mjs';
import { t } from '../i18n.mjs';
import { $, button, el } from './dom.mjs';
import { openDialog } from './interface.mjs';

export function showImpact(model, target, operations, reveal, follow) {
  const dialog = $('#impact');
  const results = $('#impact-results');
  const impact = analyzeImpact(model, target, operations);
  const evidence = (label, node, line) => button(label, () => {
    dialog.close();
    reveal(node, line);
  });
  const status = inferred => t(inferred ? 'Inferito' : 'Risolto');
  $('#impact-target').textContent = target.name + ' · ' + target.path;
  results.replaceChildren();
  function group(label, entries) {
    const section = el('section');
    const list = el('ul');
    for (const entry of entries) {
      const row = el('li');
      row.append(entry);
      list.append(row);
    }
    section.append(el('h3', t(label) + ' (' + entries.length + ')'),
      entries.length ? list : el('p', t('Nessuna evidenza trovata.'), 'muted'));
    results.append(section);
  }
  const callers = entries => entries.map(({ node, distance, inferred, edge }) =>
    evidence(node.name + ' · ' + node.path + ':' + edge.line + ' · ' + status(inferred) + ' · ' + t('Distanza') + ' ' + distance, node, edge.line));
  group('Chiamanti', callers(impact.callers));
  group('Test coinvolti', callers(impact.tests));
  group('Operazioni coinvolte', impact.operations.map(({ operation, evidence: node, inferred }) => {
    const item = el('div', undefined, 'import-controls');
    item.append(button(operation.title, () => {
      dialog.close();
      follow(operation);
    }), evidence(node.path + ':' + node.start + ' · ' + status(inferred), node, node.start));
    return item;
  }));
  group('Chiamate non risolte', impact.unresolved.map(edge => evidence(edge.name + ' · ' + edge.from.path + ':' + edge.line, edge.from, edge.line)));
  openDialog(dialog, $('#impact-target'));
}

export function installRevisionComparison() {
  const dialog = $('#revision-comparison');
  const form = $('#revision-comparison-form');
  const status = $('#revision-status');
  const results = $('#revision-results');
  const submit = form.querySelector('button[type=submit]');
  const cancel = $('#cancel-comparison');
  let controller;

  async function snapshot(input, signal, progress) {
    const source = [...input.files];
    const pathOf = file => file.webkitRelativePath.split('/').slice(1).join('/');
    const candidates = source.filter(file => isSource(pathOf(file)));
    const files = withinSourceLimits(candidates);
    if (!files.length) throw new Error(t('La revisione non contiene sorgenti supportati.'));
    const read = selected => Promise.all(selected.map(async file => ({ path: pathOf(file), text: await file.text() })));
    const model = await analyzeFiles(await read(files), undefined, signal, await read(selectProjectConfigs(source, pathOf)), progress);
    return { model, omitted: candidates.length - files.length };
  }

  function draw(comparison) {
    const labels = { added: 'Aggiunto', removed: 'Rimosso', changed: 'Modificato' };
    for (const [title, rows, describe] of [
      ['File', comparison.files, row => row.key],
      ['Simboli', comparison.symbols, row => {
        const symbol = row.after ?? row.before;
        return symbol.name + ' · ' + symbol.path + ':' + symbol.line;
      }],
      ['Collegamenti', comparison.links, row => {
        const link = row.after ?? row.before;
        return link.from.name + ' → ' + link.to.name + ' · ' + link.from.path + ':' + link.line;
      }],
    ]) {
      const group = el('details');
      group.open = Boolean(rows.length);
      group.append(el('summary', t(title) + ' (' + rows.length + ')'));
      const list = el('ul');
      for (const row of rows) {
        const item = el('li');
        const label = t(labels[row.status]) + ' · ' + describe(row);
        if (title === 'Simboli') {
          const evidence = el('details');
          evidence.append(el('summary', label));
          for (const [caption, symbol] of [['Prima', row.before], ['Dopo', row.after]]) {
            if (symbol) evidence.append(el('p', t(caption)), el('pre', symbol.text, 'code'));
          }
          item.append(evidence);
        } else item.textContent = label;
        list.append(item);
      }
      group.append(list);
      results.append(group);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    submit.disabled = true;
    cancel.hidden = false;
    results.replaceChildren();
    const progress = label => amount => { status.textContent = t(label) + ' · ' + amount + '%'; };
    status.textContent = t('Analisi dei sorgenti');
    try {
      const before = await snapshot($('#revision-before'), signal, progress('Prima'));
      const after = await snapshot($('#revision-after'), signal, progress('Dopo'));
      draw(compareProjects(before.model, after.model));
      status.textContent = before.omitted || after.omitted ? t('Confronto parziale. Alcuni file superano i limiti di importazione.') : t('Confronto completato.');
    } catch (error) {
      status.textContent = signal.aborted ? t('Analisi annullata') : error.message;
    } finally {
      if (controller.signal === signal) {
        submit.disabled = false;
        cancel.hidden = true;
      }
    }
  });
  cancel.addEventListener('click', () => controller?.abort());
  dialog.addEventListener('close', () => controller?.abort());
  return () => openDialog(dialog, $('#revision-before'));
}
