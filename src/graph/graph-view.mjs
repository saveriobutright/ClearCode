import { conceptFor } from '../analysis/teaching.mjs';

const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
const label = node => node.label ?? node.name;
const alphabetical = (a, b) => collator.compare(label(a), label(b)) || collator.compare(a.path ?? '', b.path ?? '');

export function createGraphView(model, descriptions) {
  const concepts = new Map();
  const byFile = new Map();
  for (const area of model.root.children) {
    const groups = new Map();
    for (const file of area.children) {
      const description = descriptions.get(file.path) ?? conceptFor(file);
      const title = description.title;
      if (!groups.has(title)) {
        groups.set(title, { name: title, kind: 'concept', parent: area, children: [], summary: description?.summary });
      }
      const concept = groups.get(title);
      concept.children.push(file);
      byFile.set(file, concept);
    }
    concepts.set(area, [...groups.values()]);
  }
  const parent = (node, mode) => mode === 'general' && byFile.has(node) ? byFile.get(node) : node.parent;
  const children = (node, mode) => mode === 'general' && concepts.has(node) ? concepts.get(node) : node.children;

  function connections(nodes, mode, references) {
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
      if (from && to && from !== to) result.get(from).add(to);
    }
    return result;
  }

  function layout(scope, mode, operation) {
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
      : [...model.calls, ...model.imports.filter(item => item.kind !== 'type')];
    const ordering = connections(shown, mode, runtime);
    if (scope === model.root) {
      for (const [area, targets] of ordering) if (area.support) targets.clear();
    }
    const edges = connections(shown, mode, operation ? runtime : [...runtime, ...model.imports.filter(item => item.kind === 'type')]);
    const callEdges = operation ? edges : connections(shown, mode, model.calls);
    const responseEdges = operation ? connections(shown, mode, operation.refs.filter(ref => ref.phase === 'response')) : undefined;
    const ordered = orderByCalls(ordering);
    if (scope !== model.root) return { nodes: ordered, regions: [], edges, callEdges, responseEdges };
    const regions = ordered.map(area => ({
      area, nodes: orderByCalls(connections(visible(area), mode, runtime)),
    }));
    return { nodes: regions.flatMap(({ area, nodes }) => [area, ...nodes]), regions, edges, callEdges, responseEdges };
  }

  return { parent, layout };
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
