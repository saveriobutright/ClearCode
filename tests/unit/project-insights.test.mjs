import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { analyze } from '../../src/analysis/analysis.mjs';
import { analyzeImpact, compareProjects } from '../../src/analysis/project-insights.mjs';

const load = name => readFile(new URL('../fixtures/' + name, import.meta.url), 'utf8');

test('finds callers, tests and operation evidence through a monorepo alias and workspace package', async () => {
  const root = new URL('../fixtures/monorepo/', import.meta.url);
  const files = [], configs = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = relative(fileURLToPath(root), entry.parentPath).replaceAll('\\', '/').replace(/^\.$/, '');
    const name = [path, entry.name].filter(Boolean).join('/');
    (name.endsWith('.json') ? configs : files).push({ path: name, text: await load('monorepo/' + name) });
  }
  const cache = {};
  const progress = [];
  const model = analyze(ts, files, { configs, cache, onProgress: value => progress.push(value) });
  const calculate = model.nodes.find(node => node.name === 'calculate');
  const checkout = model.nodes.find(node => node.name === 'checkout');
  const impact = analyzeImpact(model, calculate, [{ title: 'Checkout', evidence: checkout }]);
  assert.equal(impact.callers.find(row => row.node === checkout).distance, 1);
  assert.equal(impact.tests[0].node.test, 'checkout total');
  assert.equal(impact.operations[0].evidence, checkout);
  assert.ok(impact.unresolved.some(call => call.name === 'notify'));
  const traceImports = model.imports.filter(edge => edge.kind === 'dynamic' && edge.to);
  assert.deepEqual(traceImports.map(edge => edge.to.name).sort(), ['card.ts', 'cash.ts']);
  const first = cache.files.get('/packages/core/src/index.ts').source;
  const changed = files.map(file => file.path.endsWith('checkout.ts') ? { ...file, text: file.text + '\nexport const version = 2;' } : file);
  const incremental = analyze(ts, changed, { configs, cache });
  const fresh = analyze(ts, changed, { configs });
  assert.equal(cache.files.get('/packages/core/src/index.ts').source, first);
  const callSummary = result => result.calls.map(call => [call.from.name, call.to?.name, call.line]);
  assert.deepEqual(callSummary(incremental), callSummary(fresh));
  assert.deepEqual(progress, [15, 40, 90]);
});

test('compares changed source, added and removed symbols and dependencies', async () => {
  const path = 'cart.ts';
  const before = analyze(ts, [{ path, text: await load('revision-before/cart.ts') }]);
  const after = analyze(ts, [{ path, text: await load('revision-after/cart.ts') }]);
  const result = compareProjects(before, after);
  assert.deepEqual(result.files.map(file => file.status), ['changed']);
  const summary = Object.fromEntries(result.symbols.map(row => [(row.after ?? row.before).name, row.status]));
  assert.deepEqual(summary, { total: 'changed', legacy: 'removed', tax: 'added' });
  assert.equal(result.links.filter(link => link.status === 'added').length, 1);
  assert.equal(result.links.filter(link => link.status === 'removed').length, 1);
});
