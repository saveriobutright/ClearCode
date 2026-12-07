import { isEnglish, t } from '../i18n.mjs';
import { conceptFor, words } from '../analysis/teaching.mjs';
import { describeHttpOperation } from '../analysis/operations.mjs';

const collator = new Intl.Collator(isEnglish ? 'en' : 'it', { numeric: true, sensitivity: 'base' });
const humanList = new Intl.ListFormat(isEnglish ? 'en' : 'it');
const fieldNames = new Map([['title', 'titolo'], ['author', 'autore'], ['publishYear', 'anno di pubblicazione'],
  ['name', 'nome'], ['email', 'indirizzo email'], ['id', 'identificativo']]);
const label = node => node.label ?? node.name;
const alphabetical = (a, b) => collator.compare(label(a), label(b)) || collator.compare(a.path ?? '', b.path ?? '');

export function createGraphView(model, descriptions, operations = []) {
  const concepts = new Map();
  const byFile = new Map();
  const descriptionsByFile = new Map();
  for (const area of model.root.children) {
    const groups = new Map();
    for (const file of area.children) {
      const description = descriptions.get(file.path) ?? (isEnglish
        ? { title: words(file.name.replace(/\.[^.]+$/, '')) }
        : conceptFor(file));
      descriptionsByFile.set(file, description);
      const title = description.title;
      if (!groups.has(title)) {
        groups.set(title, { name: title, kind: 'concept', parent: area, children: [], ...description });
      }
      const concept = groups.get(title);
      concept.children.push(file);
      byFile.set(file, concept);
    }
    concepts.set(area, [...groups.values()]);
  }
  const parent = (node, mode) => mode === 'general' && byFile.has(node) ? byFile.get(node) : node.parent;
  const children = (node, mode) => mode === 'general' && concepts.has(node) ? concepts.get(node) : node.children;
  const simpleAreas = { api: t('Richieste e operazioni'), tools: t('Impostazioni'), assets: t('Risorse del browser') };
  const interactions = model.interactions ?? [];
  const eventsByFunction = Map.groupBy(interactions, item => item.from);
  const callsByFunction = Map.groupBy(model.calls, call => call.from);
  const triggers = Map.groupBy(interactions.filter(event => event.kind === 'trigger'), event => event.to);
  const continuations = new Map();
  const resultSummaries = {
    calculation: t('Esegue un calcolo e restituisce il risultato numerico.'),
    comparison: t('Confronta due valori e restituisce l’esito del confronto.'),
    object: t('Raggruppa più informazioni e le restituisce insieme.'),
    list: t('Costruisce e restituisce un elenco di elementi.'),
    text: t('Restituisce un testo.'),
  };
  for (const event of interactions.filter(item => item.kind === 'client')) {
    for (const continuation of event.promise?.continuations ?? []) {
      continuations.set(continuation.handler, continuation.kind);
    }
  }

  function functionDescription(node, operation) {
    if (node.kind !== 'function') return;
    const request = eventsByFunction.get(node)?.find(event => event.kind === 'client');
    const controls = triggers.get(node);
    const calls = callsByFunction.get(node) ?? [];
    if (isEnglish) {
      if (request) {
        const { requestPurpose } = describeHttpOperation(request.method, request.path);
        const fields = request.payloadFields ?? [];
        return { title: 'Request to ' + requestPurpose,
          category: 'Function that sends an HTTP request',
          summary: fields.length ? 'Sends ' + humanList.format(fields) + ' to the server.' : 'Sends ' + request.method.toUpperCase() + ' ' + request.path + ' to the server.',
          purpose: 'Asks the server to ' + requestPurpose + '.' };
      }
      const continuation = continuations.get(node);
      if (continuation) return { title: continuation === 'catch' ? 'Handle the error' : 'After the response',
        category: 'Client response handler', summary: 'Runs when the request ' + (continuation === 'catch' ? 'fails.' : 'completes.'),
        purpose: 'Determines what the app does after the request.' };
      if (controls?.length && !node.ui) return { title: words(node.name), category: 'User interaction handler',
        summary: 'Runs in response to a user interaction.', purpose: 'Handles the interaction shown in the incoming connections.' };
      if (eventsByFunction.get(node)?.some(event => event.kind === 'response')) {
        return { title: words(node.name), category: 'Server response handler', summary: 'Sends a response to the client.',
          purpose: 'Communicates the operation outcome.' };
      }
      return;
    }
    const effects = calls.flatMap(call => call.effect ? [call.effect] : []);
    const updatesLoading = effects.some(effect => effect.kind === 'loading' && effect.active);
    const control = controls?.find(event => event.control)?.control;
    if (request) {
      const currentRequest = operation?.refs.some(ref => ref.from === node && ref.explanation?.kind === 'request') ? operation : undefined;
      const { requestPurpose } = currentRequest ?? describeHttpOperation(request.method, request.path);
      const fields = request.payloadFields ?? [];
      const readableFields = fields.map(field => fieldNames.get(field) ?? words(field).toLocaleLowerCase('it'));
      const details = readableFields.length ? 'Raccoglie ' + humanList.format(readableFields) + ' e li invia al server.'
        : 'Invia al server la richiesta per ' + requestPurpose + '.';
      return {
        title: 'Invio per ' + requestPurpose,
        category: control ? 'Azione avviata dal pulsante «' + control + '»' : 'Funzione che invia una richiesta al server',
        summary: details + (updatesLoading ? ' Nel frattempo segnala che l’operazione è in corso.' : ''),
        purpose: (control ? 'Quando premi «' + control + '», chiede al server di ' : 'Chiede al server di ') + requestPurpose + '.',
      };
    }
    const continuation = continuations.get(node);
    if (continuation || effects.length) {
      const actions = [];
      if (effects.some(effect => effect.kind === 'loading' && !effect.active)) actions.push('disattiva l’indicatore di caricamento');
      if (updatesLoading) actions.push('segnala che il lavoro è in corso');
      if (effects.some(effect => effect.kind === 'notification' && effect.variant === 'error')) actions.push('mostra un messaggio di errore');
      else if (effects.some(effect => effect.kind === 'notification')) actions.push('mostra un avviso');
      if (effects.some(effect => effect.kind === 'navigation')) {
        actions.push(effects.some(effect => effect.kind === 'navigation' && effect.home) ? 'torna alla pagina iniziale' : 'apre un’altra pagina');
      }
      const error = continuation === 'catch';
      return {
        title: error ? 'Gestione dell’errore' : continuation ? t('Dopo la risposta') : 'Aggiornamento della schermata',
        category: continuation ? 'Azione successiva alla richiesta' : 'Azione dell’interfaccia',
        summary: actions.length ? 'L’app ' + humanList.format(actions) + '.'
          : error ? 'Esegue il codice previsto quando la richiesta fallisce.' : 'Esegue il codice previsto al termine della richiesta.',
        purpose: error ? 'Gestisce il caso in cui la richiesta non va a buon fine.' : 'Decide cosa mostrare all’utente dopo questo passaggio.',
      };
    }
    const replies = eventsByFunction.get(node)?.filter(event => event.kind === 'response') ?? [];
    if (replies.length) {
      const handled = [operation, ...operations].find(item => item?.route && item.start.includes(node));
      const actions = [];
      if (replies.some(reply => /^(400|422)$/.test(reply.status) && reply.branches.some(branch => branch.key))) {
        actions.push('controlla i dati della richiesta');
      }
      if (calls.some(call => /^(create|insertMany|save)$/.test(call.storageMethod ?? ''))) actions.push('salva i dati nel database');
      if (calls.some(call => /^find/i.test(call.storageMethod ?? ''))) actions.push('cerca le informazioni nel database');
      actions.push('risponde a chi ha inviato la richiesta');
      return {
        title: handled ? 'Elaborazione per ' + handled.requestPurpose : 'Risposta del server',
        category: 'Funzione del server che elabora una richiesta',
        summary: 'Il server ' + humanList.format(actions) + '.',
        purpose: handled ? 'Esegue il lavoro necessario per ' + handled.requestPurpose + '.' : 'Comunica l’esito di questo passaggio.',
      };
    }
    if (controls?.length && !node.ui) {
      if (node.behavior) return node.behavior;
      return {
        title: control ? 'Azione del pulsante «' + control + '»' : 'Azione avviata dall’utente',
        category: 'Funzione eseguita dopo un’azione dell’utente',
        summary: calls.some(call => call.to) ? 'Avvia i passaggi mostrati nei collegamenti di questa scheda.'
          : 'Risponde all’interazione con il codice che trovi in questa scheda.',
        purpose: control ? 'Definisce cosa succede quando premi «' + control + '».' : 'Reagisce a un’interazione con la schermata.',
      };
    }
    return node.behavior;
  }

  function titleFor(node, mode, operation) {
    if (mode !== 'general') return node.path ? label(node) : t(label(node));
    if (node.kind === 'area') return simpleAreas[node.name] ?? t(label(node));
    const file = ancestor(node, 'file');
    const description = descriptionsByFile.get(file);
    if (isEnglish && descriptions.has(file?.path) && (node === file || node.parent === file && file.children.length === 1)) return description.title;
    const behavior = functionDescription(node, operation);
    if (behavior) return t(behavior.title);
    if (file && (node === file || (node.parent === file
        && (file.children.length === 1 || node.ui && node.name.toLowerCase() === file.name.split('.')[0].toLowerCase())))) return description.title;
    if (/^Gestore onClick/.test(node.name)) return 'Azione al clic';
    const callback = /^Callback di (?:.*\.)?(then|catch|finally|post|get|put|delete|patch)\b/.exec(node.name);
    if (callback) {
      const titles = { then: t('Dopo la risposta'), catch: 'Gestione dell’errore', finally: 'Chiusura della richiesta' };
      return titles[callback[1]] ?? 'Elaborazione della richiesta';
    }
    return node.kind === 'function' || node.kind === 'class' ? words(label(node)) : t(label(node));
  }

  const incoming = new Map(), outgoing = new Map();
  const symbolIncoming = new Map(), symbolOutgoing = new Map();
  function index(indexed, from, to, kind) {
    if (!indexed.has(from)) indexed.set(from, new Map());
    const links = indexed.get(from);
    if (!links.has(to)) links.set(to, kind);
  }
  const renders = interactions.filter(item => item.kind === 'render');
  for (const [kind, references] of [['render', renders], ['call', model.calls], ['import', model.imports.filter(item => item.kind !== 'type')]]) {
    for (const ref of references) {
      const from = ancestor(ref.from, 'file');
      const to = ancestor(ref.to ?? ref.receiverFile, 'file');
      if (!from || !to) continue;
      if (from !== to) {
        index(outgoing, from, to, kind);
        index(incoming, to, from, kind);
      }
      if (kind !== 'import' && ref.from !== ref.to) {
        if (ref.from !== from) index(symbolOutgoing, ref.from, ref.to ?? to, kind);
        if (ref.to && ref.to !== to) index(symbolIncoming, ref.to, ref.from, kind);
      }
    }
  }
  for (const event of interactions.filter(item => item.kind === 'trigger' && item.to !== item.from)) {
    index(symbolIncoming, event.to, event.from, 'trigger');
    index(symbolOutgoing, event.from, event.to, 'trigger');
  }
  for (const event of interactions.filter(item => item.kind === 'client')) {
    for (const { handler, kind } of event.promise?.continuations ?? []) {
      const relation = kind === 'catch' ? 'error-handler' : 'continuation';
      index(symbolOutgoing, event.from, handler, relation);
      index(symbolIncoming, handler, event.from, 'after-request');
    }
  }

  function explain(node, operation) {
    const file = ancestor(node, 'file');
    const description = node.kind === 'concept' ? node : descriptionsByFile.get(file);
    const exact = node.kind === 'function' || node.kind === 'class';
    const sources = node.kind === 'concept' ? node.children : [exact ? node : file];
    const contextual = operations.includes(operation) ? [operation, ...operations.filter(item => item !== operation)]
      : operation ? [operation, ...operations] : operations;
    const operationIncoming = new Map(), operationOutgoing = new Map();
    if (exact) {
      for (const item of contextual) {
        for (const ref of item.refs) {
          if (ref.from === ref.to || !ref.from.path || !ref.to.path) continue;
          if (ref.explanation?.kind === 'request') {
            if (ref.from === node) index(operationOutgoing, node, ref.to, 'server-request');
            if (ref.to === node) index(operationIncoming, node, ref.from, 'request-origin');
          } else if (ref.httpOutcome && ref.to === node) {
            index(operationIncoming, node, ref.from, 'server-response');
          }
        }
      }
    }
    function linked(indexed) {
      const result = new Map();
      for (const source of sources) {
        for (const [target, relation] of indexed.get(source) ?? []) {
          const targetFile = ancestor(target, 'file');
          const item = exact ? target : byFile.get(targetFile);
          if (item && item !== node && !result.has(item)) result.set(item, relation);
        }
      }
      return [...result].map(([target, kind]) => ({ target, kind })).sort((a, b) => alphabetical(a.target, b.target));
    }
    function merge(first, second) {
      return [...first, ...second.filter(link => !first.some(other => link.target === other.target && link.kind === other.kind))];
    }
    const usedBy = merge(linked(operationIncoming), linked(exact ? symbolIncoming : incoming));
    const uses = merge(linked(operationOutgoing), linked(exact ? symbolOutgoing : outgoing));
    const behavior = isEnglish && descriptions.has(file?.path) ? undefined : functionDescription(node, operation);
    if (behavior) return { ...behavior, usedBy, uses };
    const localFunction = node.kind === 'function' && titleFor(node, 'general', operation) !== description?.title;
    const files = node.kind === 'concept' ? node.children : file ? [file] : [];
    const functions = files.flatMap(item => item.children).filter(item => item.kind === 'function');
    const callable = node.kind === 'function' ? node : functions.length === 1 ? functions[0] : undefined;
    const category = localFunction ? (node.ui ? t('Parte di una schermata') : t('Passaggio eseguito dall’app'))
      : description?.category ?? (file?.parent ? t('Parte di') + ' «' + titleFor(file.parent, 'general') + '»' : t('Parte del progetto'));
    const sourceSummary = callable?.ui ? t('Compone una parte visibile della schermata.') : callable?.exits?.some(exit => exit.conditions.length)
      ? t('Controlla delle condizioni che possono cambiare il risultato.') : resultSummaries[callable?.resultKind];
    const summary = (!localFunction && description?.summary) || sourceSummary || (callable?.returnsValue
      ? t('Restituisce un risultato alla parte che la richiama.') : uses.length
        ? t('Affida parte del lavoro ai componenti elencati qui sotto.') : t('Il codice analizzato non mostra un risultato o uno scambio diretto con altri componenti.'));
    const purpose = !localFunction && description?.purpose || (usedBy.length ? t('Il suo lavoro è usato dalle parti elencate qui sotto.')
      : t('Il codice analizzato non mostra quale altra parte usa il suo risultato.'));
    return { category, summary, purpose, usedBy, uses };
  }

  function connections(nodes, mode, references, evidence) {
    const visible = new Set(nodes);
    const result = new Map(nodes.map(node => [node, new Set()]));
    if (!nodes.length) return result;
    function representative(node) {
      while (node && !visible.has(node)) node = parent(node, mode);
      return node;
    }
    for (const call of references) {
      const from = representative(call.from);
      const to = representative(call.to);
      if (!from || !to || from === to) continue;
      result.get(from).add(to);
      if (evidence) {
        if (!evidence.has(from)) evidence.set(from, new Map());
        const targets = evidence.get(from);
        if (!targets.has(to)) targets.set(to, []);
        targets.get(to).push(call);
      }
    }
    return result;
  }

  const projectReferences = [...model.calls, ...renders, ...model.imports];
  const resolvedCalls = new Set(model.calls);
  function neighborhood(anchor, depth, mode, operation) {
    const sourceReferences = operation ? operation.refs : projectReferences;
    const level = ['area', 'file', 'concept'].includes(anchor.kind);
    const endpoint = node => anchor.kind === 'concept' ? byFile.get(ancestor(node, 'file')) : ancestor(node, anchor.kind);
    const references = sourceReferences.map(ref => level ? {
      ...ref, from: endpoint(ref.from), to: endpoint(ref.to), original: ref,
    } : ref).filter(ref => ref.from && ref.to && ref.from !== ref.to);
    const neighbors = new Map();
    for (const { from, to } of references) {
      if (!neighbors.has(from)) neighbors.set(from, new Set());
      if (!neighbors.has(to)) neighbors.set(to, new Set());
      neighbors.get(from).add(to);
      neighbors.get(to).add(from);
    }
    const visited = new Set([anchor]);
    let frontier = [anchor];
    for (let level = 0; level < depth && frontier.length; level++) {
      frontier = frontier.flatMap(node => [...(neighbors.get(node) ?? [])].filter(next => {
        if (visited.has(next)) return false;
        visited.add(next);
        return true;
      }));
    }
    const nodes = [...visited];
    const responses = operation && references.filter(ref => ref.phase === 'response');
    return { ...linkMaps(nodes, mode, references.filter(ref => ref.phase !== 'response'), operation, responses), nodes, regions: [],
      canExpand: frontier.some(node => [...(neighbors.get(node) ?? [])].some(next => !visited.has(next))),
      labels: new Map(nodes.map(node => [node, titleFor(node, mode, operation)])) };
  }

  function linkMaps(nodes, mode, references, operation, responses = operation?.refs.filter(ref => ref.phase === 'response')) {
    const evidence = new Map(), responseEvidence = new Map();
    const edges = connections(nodes, mode, references, evidence);
    return { edges, evidence, responseEvidence,
      callEdges: operation ? edges : connections(nodes, mode, references.filter(ref => {
        const source = ref.original ?? ref;
        return source.kind === 'render' || resolvedCalls.has(source);
      })),
      responseEdges: responses && connections(nodes, mode, responses, responseEvidence) };
  }

  function layout(scope, mode, operation, linkMode) {
    const showOperationEndpoints = operation && linkMode !== undefined;
    linkMode ??= scope === model.root ? 'areas' : 'components';
    const permitted = new Set();
    const extra = new Set();
    if (operation) {
      for (const endpoint of [...operation.start, operation.evidence, ...operation.refs.flatMap(ref => [ref.from, ref.to, ref.source])]) {
        for (let node = endpoint; node; node = parent(node, mode)) {
          permitted.add(node);
          if (node.kind === 'area' && !model.root.children.includes(node)) extra.add(node);
        }
      }
    }
    function visible(node) {
      const candidates = node === model.root ? [...children(node, mode), ...extra] : children(node, mode);
      return operation ? candidates.filter(item => permitted.has(item)) : candidates;
    }
    const shown = visible(scope);
    const runtime = operation ? operation.refs.filter(item => item.phase === 'request')
      : [...model.calls, ...renders, ...model.imports.filter(item => item.kind !== 'type')];
    const ordering = connections(shown, mode, runtime);
    if (scope === model.root) {
      for (const [area, targets] of ordering) if (area.support) targets.clear();
    }
    const references = operation ? runtime : [...runtime, ...model.imports.filter(item => item.kind === 'type')];
    const mapsFor = nodes => linkMaps(nodes, mode, references, operation);
    const ordered = orderByCalls(ordering);
    if (scope !== model.root) {
      return { nodes: ordered, regions: [], labels: new Map(ordered.map(node => [node, titleFor(node, mode, operation)])),
        ...mapsFor(linkMode === 'areas' ? [] : ordered) };
    }
    const endpoints = operation && new Set([...operation.start, ...operation.refs.flatMap(ref => [ref.from, ref.to])]);
    const regions = ordered.map(area => ({
      area, nodes: orderByCalls(connections(
        endpoints && showOperationEndpoints
          ? [...endpoints].filter(node => node !== area && ancestor(node, 'area') === area)
          : visible(area), mode, runtime)),
    }));
    const components = regions.flatMap(region => extra.has(region.area) ? [region.area, ...region.nodes] : region.nodes);
    const areaMaps = mapsFor(linkMode === 'components' ? [] : ordered);
    const nodes = regions.flatMap(({ area, nodes }) => [area, ...nodes]);
    const labels = new Map(nodes.map(node => [node, titleFor(node, mode, operation)]));
    return { nodes, regions, labels, ...areaMaps,
      componentLinks: linkMode !== 'areas' && mapsFor(components) };
  }

  return { parent, layout, neighborhood, titleFor, explain };
}

function ancestor(node, kind) {
  while (node && node.kind !== kind) node = node.parent;
  return node;
}

// Collapse cycles before ordering the graph so a caller precedes its dependencies whenever possible.
function orderByCalls(edges) {
  const visited = new Map();
  const stack = [];
  const components = [];
  const componentOf = new Map();
  function visit(node) {
    const info = { index: visited.size, low: visited.size, active: true };
    visited.set(node, info);
    stack.push(node);
    for (const next of edges.get(node)) {
      if (!visited.has(next)) {
        visit(next);
        info.low = Math.min(info.low, visited.get(next).low);
      } else if (visited.get(next).active) {
        info.low = Math.min(info.low, visited.get(next).index);
      }
    }
    if (info.low !== info.index) return;
    const component = { members: [], next: new Set(), incoming: 0, linked: false };
    let member;
    do {
      member = stack.pop();
      visited.get(member).active = false;
      componentOf.set(member, component);
      component.members.push(member);
    } while (member !== node);
    component.members.sort(alphabetical);
    components.push(component);
  }
  for (const node of edges.keys()) if (!visited.has(node)) visit(node);
  for (const [node, targets] of edges) {
    const source = componentOf.get(node);
    for (const target of targets) {
      const destination = componentOf.get(target);
      if (source === destination || source.next.has(destination)) continue;
      source.next.add(destination);
    source.linked = destination.linked = true;
      destination.incoming++;
    }
  }
  const queue = components.filter(component => component.incoming === 0);
  const ordered = [];
  let previous;
  while (queue.length) {
    queue.sort((a, b) =>
      Number(previous?.next.has(b) ?? false) - Number(previous?.next.has(a) ?? false)
      || Number(Boolean(a.members[0].support)) - Number(Boolean(b.members[0].support))
      || Number(b.linked) - Number(a.linked)
      || alphabetical(a.members[0], b.members[0]));
    const first = queue.shift();
    previous = first;
    ordered.push(...first.members);
    for (const next of first.next) {
      next.incoming--;
      if (!next.incoming) queue.push(next);
    }
  }
  return ordered;
}
