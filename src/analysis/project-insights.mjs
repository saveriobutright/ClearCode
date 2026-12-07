function resolvedEdges(model) {
  return [
    ...model.calls.filter(edge => edge.to).map(edge => ({ ...edge, kind: 'call', confidence: 'resolved' })),
    ...(model.interactions ?? []).filter(edge => edge.from && edge.to && (edge.kind === 'render' || edge.kind === 'event'))
      .map(edge => ({ ...edge, confidence: 'inferred' })),
  ];
}

export function analyzeImpact(model, target, operations) {
  const affected = new Map([[target, { distance: 0, inferred: false }]]);
  const edges = resolvedEdges(model);
  const incoming = Map.groupBy(edges, edge => edge.to);
  const queue = [target];
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index];
    const current = affected.get(node);
    for (const edge of incoming.get(node) ?? []) {
      const inferred = current.inferred || edge.confidence === 'inferred';
      const prior = affected.get(edge.from);
      if (prior && (!prior.inferred || inferred)) continue;
      affected.set(edge.from, { node: edge.from, distance: current.distance + 1, inferred, edge });
      queue.push(edge.from);
    }
  }
  const entries = [...affected.values()].filter(item => item.distance);
  return {
    callers: entries.filter(item => !item.node.test),
    tests: entries.filter(item => item.node.test),
    operations: operations.flatMap(operation => {
      const evidence = [operation.evidence, ...operation.start ?? [],
        ...(operation.refs ?? []).flatMap(ref => [ref.from, ref.to])].find(node => affected.has(node));
      return evidence ? [{ operation, evidence, inferred: affected.get(evidence).inferred }] : [];
    }),
    unresolved: model.calls.filter(edge => !edge.to && affected.has(edge.from)),
  };
}

function symbols(model) {
  const occurrences = new Map();
  const keys = new Map();
  const code = new Map();
  for (const node of model.nodes) {
    if (node.kind === 'file') {
      keys.set(node, node.path);
      continue;
    }
    if (!node.path || !['function', 'class'].includes(node.kind)) continue;
    const parent = keys.get(node.parent) ?? node.path;
    const name = node.name.replace(/ · riga \d+$/, '');
    const stem = JSON.stringify([parent, node.kind, name]);
    const count = (occurrences.get(stem) ?? 0) + 1;
    occurrences.set(stem, count);
    const key = stem + ':' + count;
    keys.set(node, key);
    const source = model.files.get(node.path) ?? '';
    const text = node.offset === undefined ? source.split(/\r?\n/).slice(node.start - 1, node.end).join('\n')
      : source.slice(node.offset, node.endOffset);
    code.set(key, { name, path: node.path, line: node.start, text: text.replace(/\r\n/g, '\n') });
  }
  return { keys, code };
}

function differences(before, after, equal) {
  return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap(key => {
    const old = before.get(key);
    const next = after.get(key);
    if (old !== undefined && next !== undefined && equal(old, next)) return [];
    return [{ key, status: old === undefined ? 'added' : next === undefined ? 'removed' : 'changed', before: old, after: next }];
  });
}

export function compareProjects(before, after) {
  const old = symbols(before);
  const next = symbols(after);
  const links = (model, keys) => new Map([
    ...resolvedEdges(model), ...model.imports.filter(edge => edge.to),
  ].flatMap(edge => {
    const from = keys.get(edge.from), to = keys.get(edge.to);
    return from && to ? [[JSON.stringify([from, to, edge.kind]), {
      from: edge.from, to: edge.to, kind: edge.kind, line: edge.line,
    }]] : [];
  }));
  return {
    files: differences(before.files, after.files, (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')),
    symbols: differences(old.code, next.code, (a, b) => a.text === b.text),
    links: differences(links(before, old.keys), links(after, next.keys), () => true),
  };
}
