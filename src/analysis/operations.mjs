import { words } from './teaching.mjs';
import { normalizePath } from './readme.mjs';
import { isEnglish, t } from '../i18n.mjs';

const methods = new Set(['get', 'post', 'put', 'patch', 'delete']);
const outputMethods = new Set(['json', 'send', 'sendStatus', 'end', 'redirect']);
const resources = new Map([
  ['books', { one: 'un libro', item: 'il libro', many: 'dei libri' }],
  ['products', { one: 'un prodotto', item: 'il prodotto', many: 'dei prodotti' }],
  ['users', { one: 'un utente', item: 'l’utente', many: 'degli utenti' }],
  ['orders', { one: 'un ordine', item: 'l’ordine', many: 'degli ordini' }],
]);

export function describeHttpOperation(method, path, sourceLabel, returnsWelcome) {
  const segments = normalizePath(path).split('/').filter(Boolean);
  const detail = segments.at(-1) === ':param' || /^\d+$/.test(segments.at(-1) ?? '');
  const segment = segments.at(detail ? -2 : -1);
  const resource = resources.get(segment?.toLowerCase());
  if (isEnglish) {
    if (!segments.length && method === 'get') {
      return returnsWelcome
        ? { title: 'Welcome message', lead: 'The server returns its welcome message.', requestPurpose: 'get the welcome message' }
        : { title: 'Home endpoint response', lead: 'See what the server returns at its main address.', requestPurpose: 'get the response from the main address' };
    }
    const singular = { books: 'book', products: 'product', users: 'user', orders: 'order' };
    const subject = singular[segment] && (detail || method !== 'get') ? singular[segment] : words(segment ?? 'project');
    const action = { get: detail ? 'Read' : 'List', post: 'Create', put: 'Update', patch: 'Update', delete: 'Delete' }[method];
    return { title: sourceLabel && !/\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|^\/\S/i.test(sourceLabel) ? sourceLabel : action + ' ' + subject,
      lead: 'Follow the request through the server to its response.', requestPurpose: action.toLowerCase() + ' ' + subject };
  }
  if (!segments.length && method === 'get') {
    return returnsWelcome
      ? { title: 'Messaggio di benvenuto', lead: 'Il server restituisce il messaggio di benvenuto.', requestPurpose: 'ottenere il messaggio di benvenuto' }
      : { title: 'Risposta all’indirizzo principale', lead: 'Mostra cosa restituisce il server quando si apre il suo indirizzo principale.',
        requestPurpose: 'ottenere la risposta all’indirizzo principale' };
  }
  if (resource) {
    const { one, item, many } = resource;
    if (method === 'get') return detail
      ? { title: 'Lettura di ' + one, lead: 'Restituisce le informazioni sul singolo elemento richiesto.', requestPurpose: 'consultare ' + item + ' selezionato' }
      : { title: 'Elenco ' + many, lead: 'Restituisce gli elementi che compongono l’elenco.', requestPurpose: 'consultare l’elenco ' + many };
    if (method === 'post' && !detail) return { title: 'Aggiunta di ' + one, lead: 'Riceve e salva i dati del nuovo elemento.', requestPurpose: 'aggiungere ' + one };
    if (detail && method === 'delete') return { title: 'Eliminazione di ' + one, lead: 'Rimuove l’elemento selezionato.', requestPurpose: 'eliminare ' + item + ' selezionato' };
    if (detail && (method === 'put' || method === 'patch')) return { title: 'Modifica di ' + one, lead: 'Aggiorna le informazioni dell’elemento selezionato.', requestPurpose: 'modificare ' + item + ' selezionato' };
  }
  const target = segment ? '«' + words(segment) + '»' : 'questa parte del progetto';
  const readableLabel = sourceLabel && !/\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|^\/\S/i.test(sourceLabel) ? sourceLabel : undefined;
  const titles = { get: detail ? 'Dettaglio di ' : 'Consultazione di ', post: 'Invio di dati a ',
    put: 'Aggiornamento di ', patch: 'Modifica di ', delete: 'Rimozione in ' };
  const verbs = { get: 'consultare ', post: 'inviare dati a ', put: 'aggiornare ', patch: 'modificare ', delete: 'rimuovere dati in ' };
  return { title: readableLabel ?? titles[method] + target,
    lead: 'Segui cosa succede dall’arrivo della richiesta alla risposta del server.',
    requestPurpose: readableLabel ? 'eseguire «' + readableLabel + '»' : verbs[method] + target };
}

function endpoint(ts, expression) {
  if (!expression) return;
  if (ts.isStringLiteralLike(expression)) return expression.text;
  if (ts.isTemplateExpression(expression)) {
    return expression.head.text + expression.templateSpans.map(item => ':' + item.expression.getText().split('.').at(-1) + item.literal.text).join('');
  }
}

function pathOf(value) {
  if (!value) return;
  const path = value.replace(/^(?:https?:)?\/\/[^/?#]+/i, '').split(/[?#]/)[0];
  if (path.startsWith('/')) return path.replace(/\/+$/, '') || '/';
}

export function conditionsAt(ts, node) {
  const branches = [];
  const condition = (statement, when) => ({
    key: statement.getSourceFile().fileName + ':' + statement.pos,
    condition: statement.expression.getText(), when,
  });
  const exits = statement => ts.isReturnStatement(statement) || ts.isThrowStatement(statement)
    || (ts.isBlock(statement) && statement.statements.length === 1 && exits(statement.statements[0]));
  for (let child = node, parent = node.parent; parent && !ts.isFunctionLike(parent); child = parent, parent = parent.parent) {
    if (ts.isIfStatement(parent)) {
      if (child === parent.thenStatement || child === parent.elseStatement) branches.unshift(condition(parent, child === parent.thenStatement));
    } else if (ts.isCatchClause(parent)) {
      branches.unshift({ error: true });
    } else if (ts.isBlock(parent) && ts.isStatement(child)) {
      const guards = [];
      for (const previous of parent.statements) {
        if (previous === child) break;
        if (ts.isIfStatement(previous) && !previous.elseStatement && exits(previous.thenStatement)) guards.push(condition(previous, false));
      }
      branches.unshift(...guards);
    }
  }
  return branches;
}

export function interactionFromCall(ts, ast, from, line, targetOf, importOf, http) {
  if (!ts.isCallExpression(ast)) return;
  if (ts.isIdentifier(ast.expression) && ast.expression.text === 'fetch') {
    const path = pathOf(endpoint(ts, ast.arguments[0]) ?? http.staticString(ast.arguments[0]));
    const options = ast.arguments[1];
    const configured = options && ts.isObjectLiteralExpression(options)
      ? options.properties.find(item => ts.isPropertyAssignment(item) && item.name.getText() === 'method') : undefined;
    const method = configured ? endpoint(ts, configured.initializer)?.toLowerCase() : 'get';
    if (path && methods.has(method)) return { from, line, kind: 'client', transport: 'fetch', path, method };
  }
  if (!ts.isPropertyAccessExpression(ast.expression)) return;
  const access = ast.expression;
  const receiver = access.expression;
  const name = access.name.text;
  const address = endpoint(ts, ast.arguments[0]) ?? http.staticString(ast.arguments[0]);
  const requestPath = pathOf(address);
  const source = { from, line, name: access.getText() };
  if (name === 'addEventListener' && ast.arguments[0] && ts.isStringLiteralLike(ast.arguments[0])) {
    const type = ast.arguments[0].text;
    const to = ast.arguments[1] && targetOf(ast.arguments[1]);
    if (to && /^(?:click|submit|change|input|keydown)$/.test(type)) return { ...source, kind: 'trigger', name: type, to };
  }
  if (methods.has(name) && address) {
    const client = http.resolve(receiver);
    if (client) {
      const absolute = /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(address);
      const path = absolute || client.base === '' ? requestPath
        : client.base && pathOf(client.base.replace(/\/+$/, '') + '/' + address.replace(/^\/+/, ''));
      if (path) return { ...source, kind: 'client', transport: 'axios', method: name, path, configuration: client.configuration, input: ast.arguments[1]?.getText() };
    }
  }
  if (/^(app|router|server)$/i.test(receiver.getText()) && requestPath) {
    if (name === 'use' && ast.arguments[1]) {
      const routeFile = importOf(ast.arguments[1])?.to;
      if (routeFile) return { ...source, kind: 'mount', path: requestPath, to: routeFile };
    }
    if (methods.has(name)) {
      const handlers = ast.arguments.slice(1).map(argument => targetOf(argument)).filter(Boolean);
      if (handlers.length) return { ...source, kind: 'route', method: name, path: requestPath, handlers };
    }
  }
  if (outputMethods.has(name)) {
    let response = receiver;
    let status;
    if (ts.isCallExpression(receiver) && ts.isPropertyAccessExpression(receiver.expression) && receiver.expression.name.text === 'status') {
      response = receiver.expression.expression;
      status = receiver.arguments[0]?.getText();
    }
    if (/^(res|response)$/.test(response.getText())) {
      if (name === 'sendStatus') status = ast.arguments[0]?.getText();
      const branches = conditionsAt(ts, ast);
      return { ...source, kind: 'response', status, branches, output: name === 'sendStatus' ? undefined : ast.arguments[0]?.getText() };
    }
  }
}

export function discoverOperations(model, sample, entrypoint) {
  const operations = [];
  const callsBySource = new Map();
  const callers = new Map();
  for (const call of model.calls) {
    if (!callsBySource.has(call.from)) callsBySource.set(call.from, []);
    callsBySource.get(call.from).push(call);
    if (call.to && !call.from.test && !fileOf(call.from)?.parent.support) {
      if (!callers.has(call.to)) callers.set(call.to, []);
      callers.get(call.to).push(call);
    }
  }
  const events = model.interactions;
  const responses = new Map();
  for (const event of events) {
    if (event.kind !== 'response') continue;
    if (!responses.has(event.from)) responses.set(event.from, []);
    responses.get(event.from).push(event);
  }
  function trace({ id, title, start, initial = [], client, clientCall, clientChain = [], route, routeSource, routeMounts, documentation, evidence, evidenceLine, lead, requestPurpose }) {
    const refs = [...initial];
    const visited = new Set();
    function walk(node, depth, phase = 'request', seen = visited, pathConditions = [], promiseBranch) {
      if (seen.has(node) || depth > 12 || refs.length >= 100) return;
      seen.add(node);
      const calls = callsBySource.get(node) ?? [];
      const entries = node.narrativeSteps?.length
        ? [...calls, ...node.narrativeSteps.map(step => ({ ...step, sourceAction: step.action }))].sort((a, b) => a.line - b.line)
        : calls;
      for (const call of entries) {
        if (refs.length >= 100) break;
        const to = call.to ?? call.receiverFile;
        if (call.sourceAction) refs.push({ phase, from: node, to: node, source: node, line: call.line,
          conditions: [...pathConditions, ...call.conditions], promiseBranch,
          explanation: { kind: 'source-step', action: call.sourceAction }, text: call.sourceAction });
        if (!to || to === node || fileOf(to)?.parent.support) continue;
        const conditions = [...pathConditions, ...call.conditions];
        refs.push({ phase, from: node, to, source: node, line: call.line, inferred: !call.to, conditions, promiseBranch,
          explanation: { kind: 'call', storage: call.storageMethod, inputs: call.inputs, action: call.journeyAction },
          text: (call.to ? 'Chiama ' : 'Usa il modulo in ') + call.name + (call.inputs ? ' con ' + call.inputs : '') + '.' });
        walk(to, depth + 1, phase, seen, conditions, promiseBranch);
        if (phase === 'request' && call.usedValue && (to.returnsValue || call.receiverFile)) {
          refs.push({ phase: 'response', from: to, to: node, source: node, line: call.line, conditions,
            explanation: { kind: 'result', storage: call.storageMethod, binding: call.resultBinding, inputs: call.inputs,
              action: call.journeyAction && call.breaksOnFalsy ? 'L’esito del comando decide se l’ascolto può riprendere.' : undefined },
            text: 'Il chiamante usa il valore prodotto da ' + call.name + '.', inferred: true });
        }
      }
      if (client && phase === 'request') {
        for (const result of responses.get(node) ?? []) {
          refs.push({ phase: 'response', from: node, to: client, source: node, line: result.line,
            conditions: [...pathConditions, ...result.branches], httpOutcome: { status: result.status },
            text: 'Invia ' + (result.status ? 'HTTP ' + result.status : 'la risposta HTTP')
              + (result.output ? ' con ' + compact(result.output) : '') + '.'
              + result.branches.map(branch => branch.error ? ' Il codice è nel blocco catch.'
                : ' Condizione ' + compact(branch.condition) + ' · ' + (branch.when ? 'vera' : 'falsa') + '.').join('') });
        }
      }
    }
    for (const node of start) walk(node, 0);
    function appendContinuations(from, promise) {
      for (const { handler, kind, line } of promise?.continuations ?? []) {
        if (refs.length >= 100) break;
        const description = { then: 'Se la promessa si risolve, esegue', catch: 'Se la promessa viene rifiutata, esegue', finally: 'Al completamento della promessa, esegue' };
        refs.push({ phase: 'response', from, to: handler, source: from, line, promiseBranch: kind,
          explanation: { kind: 'continuation' }, text: description[kind] + ' il gestore client.' });
        walk(handler, 0, 'response', new Set(), [], kind);
      }
    }
    appendContinuations(client, clientCall?.promise);
    let forwarded = clientCall?.promise?.forwards;
    for (const call of [...clientChain].reverse()) {
      if (!forwarded || !call.usedValue || refs.length >= 100) break;
      refs.push({ phase: 'response', from: call.to, to: call.from, source: call.from,
        line: call.line, text: 'Il risultato passa al chiamante tramite ' + call.name + '.', inferred: true });
      appendContinuations(call.from, call.promise);
      forwarded = call.promise?.forwards;
    }
    operations.push({ id, title, lead, route, requestPurpose, routeSource, routeMounts, transport: clientCall?.transport, clientConfig: clientCall?.configuration,
      documentation, evidence, evidenceLine, refs, fields: [...new Set([...visited].flatMap(node => node.fields ?? []))],
      start: [...start, ...(client ? [client] : [])] });
  }

  if (entrypoint) {
    trace({ id: 'manual:' + entrypoint.path + ':' + entrypoint.start + ':' + entrypoint.name,
      title: (!isEnglish && entrypoint.behavior?.title) || t('Da') + ' ' + entrypoint.name, start: [entrypoint], evidence: entrypoint, evidenceLine: entrypoint.start,
      lead: (!isEnglish && entrypoint.behavior?.summary) || t('Percorso ricostruito a partire dalla funzione selezionata.') });
    return operations;
  }

  if (sample) {
    const first = model.nodes.find(node => ['inviaRichiesta', 'requestReservation'].includes(node.name));
    const english = first?.name === 'requestReservation';
    if (first) trace({ id: 'booking', title: english ? 'Reservation' : 'Prenotazione', start: [first],
      evidence: first, lead: english ? 'Start with the requested seat count and follow the data to the reservation outcome.'
        : "Parti dal numero di posti richiesti e segui i dati fino all'esito della prenotazione." });
    return operations;
  }

  const mounts = new Map();
  for (const event of events.filter(item => item.kind === 'mount')) {
    if (!mounts.has(event.to)) mounts.set(event.to, new Set());
    mounts.get(event.to).add(event);
  }
  function* mountChains(file, ancestry = new Set(), budget = { remaining: 600 }) {
    if (--budget.remaining < 0 || ancestry.has(file) || ancestry.size >= 12) return;
    const parents = mounts.get(file);
    if (!parents) {
      yield [];
      return;
    }
    const visited = new Set([...ancestry, file]);
    for (const mount of parents) {
      for (const chain of mountChains(fileOf(mount.from), visited, budget)) yield [...chain, mount];
    }
  }
  const triggers = events.filter(item => item.kind === 'trigger');
  const triggersByHandler = new Map();
  for (const trigger of triggers) {
    if (!triggersByHandler.has(trigger.to)) triggersByHandler.set(trigger.to, trigger);
  }
  function findTrigger(node) {
    const queue = [{ node, calls: [] }];
    const visited = new Set([node]);
    for (let index = 0; index < queue.length; index++) {
      const item = queue[index];
      const trigger = triggersByHandler.get(item.node);
      if (trigger) return { trigger, calls: item.calls };
      if (item.calls.length >= 12) continue;
      for (const call of callers.get(item.node) ?? []) {
        if (queue.length >= 400) break;
        if (visited.has(call.from)) continue;
        visited.add(call.from);
        queue.push({ node: call.from, calls: [call, ...item.calls] });
      }
    }
  }
  const triggerStep = trigger => ({ phase: 'request', from: trigger.from, to: trigger.to, source: trigger.from,
    line: trigger.line, explanation: { kind: 'event', event: trigger.name, control: trigger.control },
    text: 'Il gestore è associato all’evento ' + trigger.name + '.' });
  const clientCalls = events.filter(item => item.kind === 'client').map(call => ({ call, entry: findTrigger(call.from) }));
  const registered = new Set();
  for (const route of events.filter(item => item.kind === 'route' && !fileOf(item.from)?.parent.support)) {
    for (const routeMounts of mountChains(fileOf(route.from))) {
      if (operations.length >= 60) return operations;
      const mount = routeMounts.map(item => item.path === '/' ? '' : item.path).join('');
      const path = (mount + (route.path === '/' && mount ? '' : route.path)) || '/';
      const id = route.method + ' ' + path;
      if (registered.has(id)) continue;
      registered.add(id);
      const candidates = clientCalls.filter(({ call }) => call.method === route.method && matches(call.path, path));
      const selected = candidates.find(candidate => candidate.entry) ?? candidates[0];
      const clientCall = selected?.call;
      const trigger = selected?.entry?.trigger;
      const client = clientCall?.from ?? { name: 'Client HTTP', label: 'Client HTTP', kind: 'area',
        parent: model.root, children: [], summary: 'Rappresenta chi invia la richiesta HTTP al progetto.' };
      const first = route.handlers[0];
      const initial = [{ phase: 'request', from: client, to: first, source: clientCall?.from ?? route.from,
        explanation: { kind: 'request', method: route.method, fromPage: Boolean(trigger) },
        line: clientCall?.line ?? route.line, text: 'Invia ' + route.method.toUpperCase() + ' ' + path
          + (clientCall?.input ? ' con ' + compact(clientCall.input) : '') + '.', inferred: Boolean(clientCall) }];
      if (trigger) {
        const steps = selected.entry.calls.map(call => ({ phase: 'request', from: call.from, to: call.to,
          source: call.from, line: call.line, text: 'Chiama ' + call.name + '.' }));
        initial.unshift(triggerStep(trigger), ...steps);
      }
      for (let i = 1; i < route.handlers.length; i++) {
        initial.push({ phase: 'request', from: route.handlers[i - 1], to: route.handlers[i],
          source: route.from, line: route.line, text: 'Passa al gestore successivo dichiarato nella rotta.', inferred: true });
      }
      const method = route.method.toUpperCase();
      const screenTitle = trigger?.from.screenTitle;
      const documentation = model.context?.routes.get(method + ' ' + normalizePath(path))
        ?? (screenTitle && model.context?.captions.get(screenTitle.toLowerCase()));
      const returnsWelcome = path === '/' && route.handlers.some(handler =>
        responses.get(handler)?.some(result => /^['"`].*\b(?:welcome|benvenut[oaie])\b/i.test(result.output ?? '')));
      const description = describeHttpOperation(route.method, path, documentation?.label ?? screenTitle, returnsWelcome);
      trace({ id, ...description, start: route.handlers, initial, client, clientCall,
        clientChain: selected?.entry?.calls, documentation,
        route: method + ' ' + path, routeSource: { node: route.from, line: route.line }, routeMounts,
        evidence: trigger?.from ?? clientCall?.from ?? route.from, evidenceLine: trigger?.line ?? clientCall?.line ?? route.line });
    }
  }
  if (operations.length) return operations;

  const seenTriggers = new Set();
  const mounted = events.filter(event => event.mount).map(event => event.to);
  const rendered = Map.groupBy(events.filter(event => event.kind === 'render'), event => event.from);
  const screens = new Set(mounted);
  for (const screen of screens) for (const { to } of rendered.get(screen) ?? []) screens.add(to);
  for (const trigger of triggers) {
    if (operations.length >= 40) break;
    if (seenTriggers.has(trigger.to) || fileOf(trigger.to)?.parent.support || trigger.to.test) continue;
    if (screens.size && trigger.from.path.endsWith('.svelte') && !screens.has(fileOf(trigger.from))) continue;
    seenTriggers.add(trigger.to);
    const title = (!isEnglish && trigger.to.behavior?.title) || trigger.control || words(trigger.to.name);
    trace({ id: 'event:' + trigger.from.path + ':' + trigger.line + ':' + trigger.name + ':' + trigger.to.name,
      title, start: [trigger.to], initial: [triggerStep(trigger)],
      evidence: trigger.from, evidenceLine: trigger.line, lead: (!isEnglish && trigger.to.behavior?.summary) || t("L'operazione parte da un'interazione con la schermata.") });
  }
  const candidates = model.nodes.filter(node => node.kind === 'function' && !node.test && !fileOf(node)?.parent.support
    && !seenTriggers.has(node)
    && (!callers.has(node) || node.behavior?.exposed) && (node.public || /^(handle|on[A-Z])/.test(node.name))
    && (node.returnsValue || callsBySource.get(node)?.some(call => call.to || call.receiverFile)));
  for (const [index, node] of candidates.slice(0, 40 - operations.length).entries()) {
    const title = (!isEnglish && node.behavior?.title) || words(node.name);
    trace({ id: 'function-' + index, title, start: [node], evidence: node,
      lead: (!isEnglish && node.behavior?.summary) || t('Percorso che parte da questo punto del codice.') });
  }
  return operations;
}

export function fileOf(node) {
  while (node && node.kind !== 'file') node = node.parent;
  return node;
}

function matches(candidate, route) {
  const actual = candidate.split('/');
  const expected = route.split('/');
  return actual.length === expected.length
    && expected.every((part, i) => part === actual[i] || part.startsWith(':') || actual[i].startsWith(':'));
}

function compact(text) {
  const clean = text.replace(/\s+/g, ' ');
  return clean.length > 120 ? clean.slice(0, 117) + '…' : clean;
}

