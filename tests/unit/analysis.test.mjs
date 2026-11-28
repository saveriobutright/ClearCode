import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { parse } from 'svelte/compiler';
import { analyze } from '../../src/analysis/analysis.mjs';
import { discoverOperations } from '../../src/analysis/operations.mjs';
import { createGraphView } from '../../src/graph/graph-view.mjs';

test('links a Svelte component to a TypeScript function and recognizes its test', () => {
  const model = analyze(ts, [
    { path: 'src/App.svelte', text: "<script lang='ts'>\nimport { double } from './lib/count';\nconst result = double(2);\n</script>\n<p>{result}</p>" },
    { path: 'src/lib/count.ts', text: 'export const double = (n: number) => n * 2;' },
    { path: 'tests/count.test.mjs', text: "import test from 'node:test'; import assert from 'node:assert/strict'; import { double } from '../src/lib/count.ts'; test('doubles a number', () => assert.equal(double(2), 4));" },
  ], { parseSvelte: parse, semanticAreas: true });

  assert.deepEqual(model.warnings, []);
  const componentCall = model.calls.find(call => call.from.path === 'src/App.svelte');
  assert.equal(componentCall.to.name, 'double');
  assert.equal(componentCall.line, 3);
  const recognized = model.calls.find(call => call.example)?.example;
  assert.equal(recognized.title, 'doubles a number');
  assert.deepEqual(recognized.inputs, [2]);
  assert.equal(recognized.expected, 4);
});

test('maps an Express request and response and filters unrelated graph nodes', () => {
  const model = analyze(ts, [
    { path: 'src/ui/request.js', text: "export function request() { return fetch('/books/12'); }" },
    { path: 'src/routes/books.js', text: "import { find } from '../lib/books.js'; app.get('/books/:id', (req, res) => { if (!req.params.id) return res.sendStatus(404); return res.json(find(req.params.id)); });" },
    { path: 'src/lib/books.js', text: 'export function find(id) { return id; }' },
    { path: 'src/tools/format.js', text: 'export const format = value => String(value);' },
  ], { semanticAreas: true });

  const [operation] = discoverOperations(model, false);
  assert.equal(operation.route, 'GET /books/:id');
  assert.deepEqual(operation.fields, ['params.id']);
  assert.ok(operation.refs.some(ref => ref.phase === 'request' && ref.from.name === 'request'));
  assert.ok(operation.refs.some(ref => ref.phase === 'response' && ref.text.includes('HTTP 404')));

  const view = createGraphView(model, new Map());
  const overview = view.layout(model.root, 'specific');
  const filtered = view.layout(model.root, 'specific', operation);
  assert.ok(overview.nodes.some(node => node.name === 'format.js'));
  assert.ok(filtered.nodes.some(node => node.name === 'books.js'));
  assert.ok(!filtered.nodes.some(node => node.name === 'format.js'));
});

