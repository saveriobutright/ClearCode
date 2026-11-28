import { words } from './teaching.mjs';

const methods = new Map([['get', 'Leggi'], ['post', 'Crea'], ['put', 'Aggiorna'],
  ['patch', 'Modifica'], ['delete', 'Elimina']]);
const outputMethods = new Set(['json', 'send', 'sendStatus', 'end', 'redirect']);

function endpoint(ts, expression) {
  if (!expression) return;
  if (ts.isStringLiteralLike(expression)) return expression.text;
  if (ts.isTemplateExpression(expression)) {
    return expression.head.text + expression.templateSpans.map(item => ':' + item.expression.getText().split('.').at(-1) + item.literal.text).join('');
  }
}

function pathOf(value) {
  if (!value) return;
  const path = value.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  if (path.startsWith('/')) return path.replace(/\/+$/, '') || '/';
}

export function interactionFromCall(ts, ast, from, line, targetOf, importOf) {
  if (!ts.isCallExpression(ast)) return;
  if (ts.isIdentifier(ast.expression) && ast.expression.text === 'fetch') {
    const path = pathOf(endpoint(ts, ast.arguments[0]));
    const options = ast.arguments[1];
    const configured = options && ts.isObjectLiteralExpression(options)
      ? options.properties.find(item => ts.isPropertyAssignment(item) && item.name.getText() === 'method') : undefined;
    const method = configured ? endpoint(ts, configured.initializer)?.toLowerCase() : 'get';
    if (path && methods.has(method)) return { from, line, kind: 'client', path, method };
  }
  if (!ts.isPropertyAccessExpression(ast.expression)) return;
  const access = ast.expression;
  const receiver = access.expression;
  const name = access.name.text;
  const requestPath = pathOf(endpoint(ts, ast.arguments[0]));
  const source = { from, line, name: access.getText() };
  const imported = importOf(receiver);
  if (imported?.name === 'axios' && methods.has(name) && requestPath) {
    return { ...source, kind: 'client', method: name, path: requestPath, input: ast.arguments[1]?.getText() };
  }
  if (/^(app|router|server)$/i.test(receiver.getText()) && requestPath) {
    if (name === 'use' && ast.arguments[1]) {
      const routeFile = importOf(ast.arguments[1])?.to;
      if (routeFile) return { ...source, kind: 'mount', path: requestPath, to: routeFile };
    }
    if (methods.has(name)) {
      const handlers = ast.arguments.slice(1).map(targetOf).filter(Boolean);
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
      let condition;
      for (let ancestor = ast.parent; ancestor && !ts.isFunctionLike(ancestor); ancestor = ancestor.parent) {
        if (ts.isIfStatement(ancestor)) {
          condition = ancestor.expression.getText();
          break;
        }
      }
      return { ...source, kind: 'response', status, condition, output: name === 'sendStatus' ? undefined : ast.arguments[0]?.getText() };
    }
  }
}

export function discoverOperations(model, sample) {
  const operations = [];
  const callsBySource = new Map();
  const incoming = new Set();
  for (const call of model.calls) {
    if (!callsBySource.has(call.from)) callsBySource.set(call.from, []);
    callsBySource.get(call.from).push(call);
    if (call.to && !fileOf(call.from)?.parent.support) incoming.add(call.to);
  }
  const events = model.interactions;
  const responses = new Map();
  for (const event of events) {
    if (event.kind !== 'response') continue;
    if (!responses.has(event.from)) responses.set(event.from, []);
    responses.get(event.from).push(event);
  }
  function trace({ id, title, start, initial = [], client, route, evidence, evidenceLine, lead }) {
    const refs = [...initial];
    const visited = new Set();
    function walk(node, depth) {
      if (visited.has(node) || depth > 12 || refs.length >= 100) return;
      visited.add(node);
      for (const call of callsBySource.get(node) ?? []) {
        if (refs.length >= 100) break;
        const to = call.to ?? call.receiverFile;
        if (!to || to === node || fileOf(to)?.parent.support) continue;
        refs.push({ phase: 'request', from: node, to, source: node, line: call.line,
          text: (call.to ? 'Chiama ' : 'Usa il modulo in ') + call.name + (call.inputs ? ' con ' + call.inputs : '') + '.' });
        walk(to, depth + 1);
        if (call.usedValue && (to.returnsValue || call.receiverFile)) {
          refs.push({ phase: 'response', from: to, to: node, source: node, line: call.line,
            text: 'Il chiamante usa il valore prodotto da ' + call.name + '.', inferred: true });
        }
      }
      if (client) {
        for (const result of responses.get(node) ?? []) {
          refs.push({ phase: 'response', from: node, to: client, source: node, line: result.line,
            text: 'Invia ' + (result.status ? 'HTTP ' + result.status : 'la risposta HTTP')
              + (result.output ? ' con ' + compact(result.output) : '') + '.'
              + (result.condition ? ' È all’interno di un ramo che controlla ' + compact(result.condition) + '.' : '') });
        }
      }
    }
    for (const node of start) walk(node, 0);
    operations.push({ id, title, lead, route, evidence, evidenceLine, refs, fields: [...new Set([...visited].flatMap(node => node.fields ?? []))],
      start: [...start, ...(client ? [client] : [])] });
  }

  if (sample) {
    const first = model.nodes.find(node => node.name === 'inviaRichiesta');
    if (first) trace({ id: 'booking', title: 'Prenotazione', start: [first],
      evidence: first, lead: 'Parti dal numero di posti richiesti e segui i dati fino all’esito della prenotazione.' });
    return operations;
  }

  const mounts = new Map();
  for (const event of events.filter(item => item.kind === 'mount')) {
    if (!mounts.has(event.to)) mounts.set(event.to, new Set());
    mounts.get(event.to).add(event.path);
  }
  const clientCalls = events.filter(item => item.kind === 'client');
  const registered = new Set();
  for (const route of events.filter(item => item.kind === 'route' && !fileOf(item.from)?.parent.support)) {
    for (const mount of mounts.get(fileOf(route.from)) ?? ['']) {
      if (operations.length >= 60) return operations;
      const path = (mount + (route.path === '/' && mount ? '' : route.path)) || '/';
      const id = route.method + ' ' + path;
      if (registered.has(id)) continue;
      registered.add(id);
      const candidates = clientCalls.filter(candidate => candidate.method === route.method && matches(candidate.path, path));
      const clientCall = candidates[0];
      const client = clientCall?.from ?? { name: 'Client HTTP', label: 'Client HTTP', kind: 'area',
        parent: model.root, children: [], summary: 'Rappresenta chi invia la richiesta HTTP al progetto.' };
      const first = route.handlers[0];
      const initial = [{ phase: 'request', from: client, to: first, source: clientCall?.from ?? route.from,
        line: clientCall?.line ?? route.line, text: 'Invia ' + route.method.toUpperCase() + ' ' + path
          + (clientCall?.input ? ' con ' + compact(clientCall.input) : '') + '.', inferred: Boolean(clientCall) }];
      for (let i = 1; i < route.handlers.length; i++) {
        initial.push({ phase: 'request', from: route.handlers[i - 1], to: route.handlers[i],
          source: route.from, line: route.line, text: 'Passa al gestore successivo dichiarato nella rotta.', inferred: true });
      }
      trace({ id, title: methods.get(route.method) + ' · ' + path, start: route.handlers, initial, client,
        route: route.method.toUpperCase() + ' ' + path, evidence: clientCall?.from ?? route.from, evidenceLine: clientCall?.line ?? route.line,
        lead: 'Flusso ricostruito dalla rotta HTTP dichiarata nel sorgente.' });
    }
  }
  if (operations.length) return operations;

  const candidates = model.nodes.filter(node => node.kind === 'function' && !node.test && !fileOf(node)?.parent.support
    && !incoming.has(node) && (node.public || /^(handle|on[A-Z])/.test(node.name))
    && (node.returnsValue || callsBySource.get(node)?.some(call => call.to || call.receiverFile)));
  for (const [index, node] of candidates.slice(0, 40).entries()) {
    trace({ id: 'function-' + index, title: words(node.name), start: [node], evidence: node,
      lead: 'Possibile operazione dedotta da una funzione di ingresso nel codice.' });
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

