import { isEnglish, t } from '../i18n.mjs';
import { booking } from './demo.mjs';

export function journeyPaths(model, operation) {
  if (operation.id === 'booking') return bookingPaths(model, operation);
  const { refs } = operation;
  function describeSteps(references) {
    const guards = new Map();
    return references.filter(ref => {
      const guard = ref.phase === 'response' ? ref.from : ref.to;
      if (guard.behavior?.kind !== 'active-run') return true;
      if (!guards.has(guard)) guards.set(guard, new Set());
      const recorded = guards.get(guard);
      if (recorded.has(ref.phase)) return false;
      recorded.add(ref.phase);
      return true;
    }).map(ref => stepForRef(ref, operation));
  }
  const responses = refs.filter(ref => ref.httpOutcome);
  if (responses.length) {
    const labels = responses.map(responseLabel);
    return responses.map((response, index) => {
      const { status } = response.httpOutcome;
      const knownStatus = /^\d{3}$/.test(status ?? '') ? Number(status) : undefined;
      const branch = operation.transport === 'fetch' ? 'then'
        : operation.transport === 'axios' && knownStatus ? (knownStatus >= 200 && knownStatus < 300 ? 'then' : 'catch') : undefined;
      const relevant = refs.filter(ref => (!ref.httpOutcome || ref === response) && compatible(ref.conditions, response.conditions)
        && (!branch || !ref.promiseBranch || ref.promiseBranch === 'finally' || ref.promiseBranch === branch));
      const label = labels[index];
      const occurrence = labels.slice(0, index + 1).filter(value => value === label).length;
      return { label: labels.indexOf(label) === labels.lastIndexOf(label) ? label : label + ' (' + occurrence + ')',
        steps: describeSteps(relevant), outcome: label };
    });
  }
  const entry = operation.start[0] ?? operation.evidence;
  if (entry?.exits?.length > 1) {
    return entry.exits.map((exit, index) => {
      const error = exit.action.startsWith('throw');
      const empty = exit.action === 'return' || /^return\s*(?:;|null;?)$/.test(exit.action);
      const action = isEnglish ? (error ? 'The operation throws an error.' : empty
        ? 'The function exits without returning a value.' : 'The function returns the value shown on this line.')
        : error ? "L'operazione si interrompe con un errore."
        : empty && entry.behavior?.kind === 'excerpt' ? 'Il confronto termina senza un estratto da mostrare.'
          : empty ? 'La funzione termina qui, senza restituire un valore.'
            : entry.behavior?.result ? 'La funzione restituisce ' + entry.behavior.result + '.'
              : 'Il risultato è il valore restituito da questa riga.';
      return {
        label: (error ? t('Interruzione') : t('Esito')) + ' ' + (index + 1),
        steps: [...describeSteps(refs.filter(ref => compatible(ref.conditions, exit.conditions))),
          { node: entry, source: entry, line: exit.line, action, edges: [] }],
      };
    });
  }
  return [{ label: operation.title, steps: refs.length ? describeSteps(refs) : [{
    node: entry, source: operation.evidence ?? entry, line: operation.evidenceLine ?? entry?.start,
    action: operation.entryNarrative ?? (isEnglish ? 'The operation starts at the source shown here.'
      : entry?.behavior?.summary ?? "L'operazione inizia qui. Il codice mostra il lavoro svolto in questo passaggio."),
    fullSource: true, edges: [],
  }] }];
}

export function relatedJourneys(model, operation, edges) {
  const targets = new Map();
  for (const ref of edges) {
    const node = ref.to;
    if (!model.files.has(node?.path) || node === operation.evidence || targets.has(node)) continue;
    const kind = ref.explanation?.kind;
    if (kind === 'continuation') {
      if (ref.promiseBranch === 'catch') {
        targets.set(node, { node, title: t('Gestione dell’errore'), label: t('Esplora la gestione dell’errore'),
          narrative: t('Qui l’app gestisce l’errore ricevuto. Il codice mostra come reagisce.') });
      } else {
        targets.set(node, { node, title: t('Gestione della risposta'), label: t('Segui cosa succede dopo la risposta'),
          narrative: t('Qui l’app decide cosa fare dopo aver ricevuto la risposta.') });
      }
    } else if (kind === 'request') {
      targets.set(node, { node, title: t('Elaborazione della richiesta'), label: t('Segui l’elaborazione sul server') });
    } else if (kind === 'event' || kind === 'call' || (ref.phase === 'request' && node.kind === 'function')) {
      targets.set(node, ref.explanation?.storage
        ? { node, title: t('Accesso ai dati'), label: t('Esplora l’accesso ai dati'), narrative: t('Qui è definito come l’app accede ai dati usati in questo passaggio.') }
        : { node, label: t('Esplora questo passaggio') });
    }
  }
  return [...targets.values()];
}

function compatible(left = [], right = []) {
  return !left.some(branch => branch.key && right.some(other => other.key === branch.key && other.when !== branch.when));
}

function responseLabel(ref) {
  const status = Number(ref.httpOutcome.status);
  if (status === 201) return t('Creazione riuscita');
  if (status >= 200 && status < 300) return t('Operazione riuscita');
  if (status === 400 || status === 422) return t('Dati non validi');
  if (status === 404) return t('Elemento non trovato');
  if (status === 401 || status === 403) return t('Accesso negato');
  if (status === 409) return t('Conflitto con i dati esistenti');
  if (status >= 500 && status < 600) return t('Problema sul server');
  return status >= 400 && status < 500 ? t('Richiesta rifiutata') : t('Risposta del server');
}

function stepForRef(ref, operation) {
  return { node: ref.from, source: ref.source, line: ref.line, action: describe(ref, operation), edges: ref.from === ref.to ? [] : [ref] };
}

function describe(ref, operation) {
  const detail = ref.explanation;
  if (isEnglish) {
    const from = ref.from.name;
    const to = ref.to.name;
    if (detail?.kind === 'event') return detail.control
      ? 'The user interacts with “' + detail.control + '”, starting the operation.' : 'A user interaction starts the operation.';
    if (detail?.kind === 'request') return 'The app sends ' + (operation.route ?? 'a request') + ' to the server.';
    if (ref.httpOutcome) return 'The server responds. Outcome: ' + t(responseLabel(ref)) + '.';
    if (detail?.kind === 'continuation') return ref.promiseBranch === 'catch'
      ? 'The app passes the error to ' + to + '.' : 'The app passes control to ' + to + ' after the request.';
    if (detail?.kind === 'source-step') return 'This step is shown in the highlighted source.';
    if (ref.phase === 'response') return to + ' receives the result from ' + from + '.';
    return from + ' calls ' + to + (ref.line ? ' on line ' + ref.line : '') + '.';
  }
  if (detail?.kind === 'source-step') return detail.action;
  if (detail?.action) return detail.action;
  const booksRoute = /\/books?\/?$/i.test(operation.route ?? '');
  const book = operation.route?.split(/[ /]+/).some(segment => /^books?$/i.test(segment));
  if (detail?.kind === 'event') {
    if (/^(on)?click$/i.test(detail.event)) {
      if (detail.control && booksRoute && operation.route.startsWith('POST ')) return 'L’utente preme «' + detail.control + '» per salvare il nuovo libro.';
      if (detail.control && book && operation.route.startsWith('DELETE ')) return 'L’utente preme «' + detail.control + '» per confermare l’eliminazione del libro.';
      return detail.control ? 'L’utente preme «' + detail.control + '» e avvia l’operazione.' : 'L’utente avvia l’operazione dalla pagina.';
    }
    if (/^(on)?submit$/i.test(detail.event)) return 'L’utente invia il modulo.';
    if (/^(on)?(change|input)$/i.test(detail.event)) return 'L’operazione parte quando l’utente modifica un valore.';
    return 'Un’azione dell’utente avvia l’operazione.';
  }
  if (detail?.kind === 'request') {
    const subject = detail.fromPage ? 'La pagina ' : 'L’app ';
    if (detail.method === 'post') return subject + (booksRoute
      ? 'invia al server i dati del nuovo libro per salvarlo.' : 'invia al server i dati necessari per eseguire l’operazione.');
    if (detail.method === 'delete') return subject + 'chiede al server di eliminare ' + (book ? 'il libro.' : 'l’elemento selezionato.');
    if (detail.method === 'put' || detail.method === 'patch') return subject + 'invia al server ' + (book ? 'le modifiche al libro.' : 'i dati da aggiornare.');
    return subject + 'chiede al server i dati da consultare.';
  }
  if (ref.httpOutcome) {
    const label = responseLabel(ref);
    if (label === t('Creazione riuscita')) return 'Il server conferma che ' + (book ? 'il libro è stato creato.' : 'il nuovo elemento è stato creato.');
    if (label === t('Operazione riuscita')) return book && operation.route.startsWith('DELETE ')
      ? 'Il server conferma che il libro è stato eliminato.' : 'Il server conferma che l’operazione è riuscita.';
    if (label === t('Dati non validi')) return 'Il server rifiuta la richiesta perché i dati inviati non sono validi.';
    if (label === t('Elemento non trovato')) return book ? 'Il server avvisa la pagina che il libro richiesto non è stato trovato.'
      : 'Il server avvisa l’app che l’elemento richiesto non è stato trovato.';
    if (label === t('Problema sul server')) return 'Si verifica un problema durante l’operazione e il server restituisce un errore.';
    if (label === t('Risposta del server')) return 'Il server conclude questo passaggio con una risposta.';
    return 'Il server risponde alla richiesta. Esito: ' + label.toLowerCase() + '.';
  }
  if (detail?.storage) {
    if (detail.kind === 'result') return book && detail.storage === 'create'
      ? 'Il database restituisce il libro appena salvato.' : 'Il database restituisce l’esito dell’operazione.';
    if (/^(create|insertMany|save)$/.test(detail.storage)) return 'Il server salva ' + (book ? 'il nuovo libro' : 'i nuovi dati') + ' nel database.';
    if (/delete/i.test(detail.storage)) return 'Il server cerca ' + (book ? 'il libro' : 'l’elemento richiesto') + ' nel database per eliminarlo.';
    if (/update|replace/i.test(detail.storage)) return 'Il server aggiorna i dati nel database.';
    if (/^(find|count|aggregate|exists|distinct)/i.test(detail.storage)) return 'Il server consulta il database per proseguire l’operazione.';
    return 'Il server esegue un’operazione sul database.';
  }
  if (detail?.kind === 'continuation') {
    if (ref.promiseBranch === 'catch') return 'L’app riceve un errore e passa alla sua gestione.';
    if (ref.promiseBranch === 'then') return 'L’app riceve la risposta e continua a elaborarla.';
    return 'L’app completa le ultime attività dopo la richiesta.';
  }
  const isReturn = ref.phase === 'response' && detail?.kind !== 'call';
  const behavior = (isReturn ? ref.from : ref.to).behavior;
  const destination = ref.to.behavior?.title ?? ref.to.label ?? ref.to.name;
  if (isReturn) {
    if (behavior?.result) {
      if (behavior.kind === 'normalize-text' && detail?.inputs === 'term') return 'Il confronto riceve la frase cercata con caratteri e spazi uniformati.';
      if (behavior.kind === 'normalize-text' && detail?.inputs === 'text') return 'Il confronto riceve il testo della pagina con caratteri e spazi uniformati.';
      return 'Questo passaggio restituisce ' + behavior.result + '.';
    }
    const origin = behavior?.title ?? ref.from.label ?? ref.from.name;
    if (detail?.binding) return '«' + destination + '» salva il valore restituito da «' + origin + '» in «' + detail.binding + '».';
    return '«' + destination + '» usa il valore restituito da «' + origin + '».';
  }
  if (behavior?.kind === 'normalize-text' && detail?.inputs === 'term') return 'Uniforma la frase cercata per poterla confrontare con il testo della pagina.';
  if (behavior?.kind === 'normalize-text' && detail?.inputs === 'text') return 'Uniforma il testo della pagina prima di cercare la frase.';
  if (behavior?.action) return behavior.action;
  const origin = ref.from.behavior?.title ?? ref.from.label ?? ref.from.name;
  return '«' + origin + '» richiama «' + destination + '»' + (detail?.inputs ? ' con «' + detail.inputs + '».' : '.');
}

function bookingPaths(model, operation) {
  const { steps } = booking;
  const [request, create, read, check] = steps.map(([name]) => name);
  const nodes = new Map(steps.map(([name]) => [name, model.nodes.find(node => node.kind === 'function' && node.name === name)]));
  const edge = (from, to, phase) => operation.refs.find(ref => ref.from === nodes.get(from) && ref.to === nodes.get(to) && ref.phase === phase);
  const edges = [
    [edge(request, create, 'request')],
    [edge(create, read, 'request')],
    [edge(read, create, 'response'), edge(create, check, 'request')],
    [edge(check, create, 'response')],
    [edge(create, request, 'response')],
  ];
  return [false, true].map(accepted => ({
    label: accepted ? t('Accettata · 2 posti richiesti') : t('Rifiutata · 3 posti richiesti'),
    outcome: accepted ? t('Prenotazione accettata') : t('Posti insufficienti'),
    steps: steps.map(([name, description, line], index) => {
      const node = nodes.get(name);
      let action = description;
      if (accepted && index === 0) action = t('L’utente chiede due posti.');
      if (accepted && index === 3) action = t('Due posti disponibili bastano per una richiesta di due.');
      if (accepted && index === 4) action = 'Il servizio restituisce “Prenotazione accettata”.';
      return { node, source: node, action, line: accepted && index === 4 ? node.end - 1 : line, edges: edges[index].filter(Boolean) };
    }),
  }));
}
