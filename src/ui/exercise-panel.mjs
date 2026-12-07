import { t } from '../i18n.mjs';
import { analyzeComparison, defaultInputs, formatResult, runExercise } from '../analysis/exercise.mjs';
import { $, button, el, flow } from './dom.mjs';
import { booking } from './demo.mjs';

export function renderDemoExercise(ts, sample) {
  const panel = $('#exercise');
  panel.replaceChildren();
  if (!sample) return;
  const title = el('h2', t('Prova il confronto'));
  panel.append(title, el('p', t('Imposta entrambi i valori a 3. Prevedi il risultato, poi sostituisci >= con > e riprova.')));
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
  const requested = input(t('Posti richiesti'), 3);
  const available = input(t('Posti disponibili'), 2);
  const edit = el('textarea');
  edit.rows = 2;
  edit.value = 'return ' + booking.comparison.available + ' >= ' + booking.comparison.requested + ';';
  edit.spellcheck = false;
  edit.setAttribute('aria-label', t('Istruzione da provare'));
  const result = el('div');
  result.setAttribute('role', 'status');
  function run() {
    try {
      const values = { [booking.comparison.requested]: requested.valueAsNumber, [booking.comparison.available]: available.valueAsNumber };
      if (!Object.values(values).every(value => Number.isInteger(value) && value >= 0)) throw new Error(t('Inserisci un numero intero non negativo per entrambi i valori.'));
      const comparison = analyzeComparison(ts, edit.value, values);
      result.replaceChildren(flow([t('Posti richiesti') + ': ' + requested.valueAsNumber + ' · ' + t('Posti disponibili') + ': ' + available.valueAsNumber,
        comparison.condition + ' → ' + (comparison.accepted ? t('vero') : t('falso')),
        comparison.accepted ? t('Prenotazione accettata') : t('Posti insufficienti')]));
    } catch (error) {
      result.textContent = error.message;
    }
  }
  const editorLabel = el('label', t('Istruzione da provare'), 'editor-label');
  editorLabel.append(edit);
  panel.append(editorLabel, button(t('Esegui confronto'), run), result);
  run();
}

export function renderProjectExercise(panel, node, { ts, model, inbound, outbound, open }) {
  const relevant = node.kind === 'file' ? model.calls.filter(call => call.from.path === node.path || call.to?.path === node.path) : [...inbound, ...outbound];
  const tests = new Map();
  for (const call of relevant) {
    if (call.from.test && call.to) tests.set(call.from, call);
  }
  tests.delete(node);
  if (tests.size) panel.append(el('h3', t('Test nel progetto')));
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
    if (node.kind === 'function') panel.append(el('p', t('Nessuna prova eseguibile qui. Il banco di prova supporta solo alcune funzioni isolate e alcuni casi con valori espliciti.'), 'muted'));
    return;
  }
  const section = el('section', undefined, 'function-exercise');
  section.append(el('h3', t('Prova la funzione')));
  const selector = el('select');
  const selectLabel = el('label', t("Caso di prova") + " ");
  selector.setAttribute('aria-label', t("Caso di prova"));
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
      const label = el('label', t("Parametro") + " " + name);
      const editor = el('textarea');
      editor.rows = typeof initial === 'string' && initial.includes('\n') ? 3 : 1;
      editor.maxLength = 5000;
      editor.value = typeof initial === 'string' ? initial : JSON.stringify(initial);
      label.append(editor);
      argumentsFields.append(label);
      return () => typeof initial === 'string' ? editor.value : JSON.parse(editor.value);
    });
    const codeLabel = el('label', t("Corpo della funzione"));
    const codeInput = el('textarea');
    codeInput.rows = 6;
    codeInput.maxLength = 5000;
    codeInput.spellcheck = false;
    codeInput.value = definition.code;
    codeLabel.append(codeInput);
    const result = el('div');
    result.setAttribute('role', 'status');
    fields.replaceChildren(guidance);
    if (example) fields.append(button(t("Vai al caso di partenza"), () => open(example.from, example.line)));
    fields.append(argumentsFields, codeLabel, button(t("Esegui prova"), () => {
      try {
        const values = readArguments.map(read => read());
        const outcome = runExercise(ts, definition, codeInput.value, values);
        const actual = formatResult(outcome.result);
        const output = ['Input ' + JSON.stringify(values), ...outcome.branches.slice(0, 12).map(branch => branch.condition + ' → ' + (branch.passed ? t('vero') : t('falso'))), 'Risultato ' + actual];
        if (example && JSON.stringify(values) === JSON.stringify(inputs)) {
          const expected = formatResult(example.expected);
          output.push(expected === actual ? t('Corrisponde al test esistente') : 'Atteso dal test: ' + expected);
        }
        result.replaceChildren(flow(output));
      } catch (error) {
        result.textContent = error instanceof SyntaxError ? t("Controlla il formato dei parametri. Usa un numero, true o false, null oppure un array JSON valido.") : error.message;
      }
    }), result);
  }
  selector.addEventListener('change', loadCase);
  loadCase();
  panel.append(section);
}
