import { isEnglish, t } from '../i18n.mjs';
import { $, button, el } from './dom.mjs';
import { openDialog } from './interface.mjs';

export function createConnectionsPanel(openSource) {
  const dialog = $('#edge-dialog');
  const browser = $('#edge-browser');
  const list = $('#edge-list');
  let context;

  const caption = ({ from, to, phase }) =>
    context.title(from) + ' → ' + context.title(to) + (phase ? ' · ' + (phase === 'response' ? t('Risposta') : t('Richiesta')) : '');

  function show(edge) {
    if (!context) return;
    $('#edge-endpoints').textContent = caption(edge);
    $('#edge-evidence').replaceChildren(...edge.refs.map(projected => {
      const ref = projected.original ?? projected;
      const source = ref.source ?? ref.from;
      const importRef = context.imports.has(ref);
      const directCall = context.callsBySource.get(source)?.get(ref.line)?.some(call => call.from === ref.from && call.to === ref.to);
      const resolved = !ref.inferred && (importRef || ref.kind === 'render' || (Boolean(ref.to) && directCall &&
        (!ref.phase || !ref.explanation || ref.explanation.kind === 'call')));
      const type = importRef ? ref.kind === 'type' ? t('Riferimento di tipo') : t('Importazione')
        : ref.kind === 'render' ? t('Componente visualizzato') : resolved ? t('Chiamata') : t('Passaggio ricostruito');
      const row = el('li');
      row.append(el('strong', type + ' · ' + (resolved ? t('Risolto nel sorgente') : t('Dedotto dall’analisi'))));
      if (isEnglish && directCall && resolved) {
        row.append(el('p', ref.from.name + ' calls ' + ref.to.name + ' on line ' + ref.line + '.'));
      } else if (isEnglish && ref.phase) {
        row.append(el('p', ref.phase === 'response'
          ? ref.to.name + ' receives a result or response from ' + ref.from.name + '.'
          : 'The analysis links ' + ref.from.name + ' to ' + ref.to.name + '.'));
      } else if (ref.text || ref.name) row.append(el('p', t(ref.text ?? ref.name)));
      if (source?.path && Number.isInteger(ref.line)) {
        row.append(button(source.path + ':' + ref.line, () => {
          dialog.close();
          openSource(source, ref.line);
        }));
      } else row.append(el('p', t('Riga di origine non disponibile.'), 'muted'));
      return row;
    }));
    openDialog(dialog, dialog.querySelector('[data-close]'));
  }

  function draw() {
    if (!context || !browser.open) return;
    const entries = [];
    for (const maps of [context.layout, context.layout.componentLinks].filter(Boolean)) {
      for (const [phase, evidence] of [[maps.responseEdges ? 'request' : undefined, maps.evidence], ['response', maps.responseEvidence]]) {
        for (const [from, targets] of evidence ?? []) {
          for (const [to, refs] of targets) entries.push({ from, to, refs, phase });
        }
      }
    }
    list.replaceChildren(...entries.map(edge => button(caption(edge), () => show(edge))));
    if (!entries.length) list.append(el('p', t('Nessuna freccia in questa vista.'), 'muted'));
  }
  browser.addEventListener('toggle', draw);
  return { show, set(layout, title, references) { context = { layout, title, ...references }; draw(); } };
}
