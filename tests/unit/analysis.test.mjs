import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { parse } from 'svelte/compiler';
import { analyze } from '../../src/analysis/analysis.mjs';
import { discoverOperations } from '../../src/analysis/operations.mjs';
import { createGraphView } from '../../src/graph/graph-view.mjs';
import { demo, demoConcepts } from '../../src/ui/demo.mjs';
import { journeyPaths } from '../../src/ui/journey-paths.mjs';

test('explains a PDF journey from source and resolves a Svelte binding and a dynamic import', () => {
  const model = analyze(ts, [
    { path: 'src/main.ts', text: "import { mount } from 'svelte'; import App from './App.svelte'; mount(App, { target: document.body });" },
    { path: 'src/App.svelte', text: `<script lang="ts">import Panel from './Panel.svelte';
      let panel: { find(term: string): Promise<void> };
      function start() { return panel.find('frase'); }
    </script><h1>Archivio</h1><Panel bind:this={panel} /><button onclick={start}>Avvia</button>` },
    { path: 'src/Panel.svelte', text: `<script lang="ts">
      export async function find(term: string) {
        const { run } = await import('./reader');
        await run(new File([], 'page.pdf'), term);
      }
    </script><h2>Ricerca</h2>` },
    { path: 'src/reader.ts', text: `import { getDocument } from 'pdfjs-dist';
      async function load(file: File) { return getDocument({ data: await file.arrayBuffer() }); }
      function prepare(text: string) { return text.normalize('NFKC').replaceAll('  ', ' ').trim(); }
      function excerpt(text: string, term: string) { const normalized = prepare(text); return normalized.indexOf(term) >= 0 ? normalized.slice(0, 10) : null; }
      export async function run(file: File, term: string) {
        const task = await load(file);
        const pdf = await task.promise;
        const page = await pdf.getPage(1);
        const content = await page.getTextContent();
        return excerpt(content.items.join(' '), term);
      }` },
  ], { parseSvelte: parse, semanticAreas: true });
  const operations = discoverOperations(model, false);
  const view = createGraphView(model, new Map(), operations);
  const launch = model.nodes.find(node => node.name === 'main.ts');
  const run = model.nodes.find(node => node.name === 'run');
  assert.match(view.explain(launch).summary, /inserisce nella finestra/);
  assert.ok(view.explain(launch).uses.some(link => view.titleFor(link.target, 'general') === 'Schermata principale'));
  assert.ok(model.calls.some(call => call.from.name === 'start' && call.to?.name === 'find'));
  assert.ok(model.calls.some(call => call.from.name === 'find' && call.to === run));
  assert.ok(operations.some(operation => operation.title === 'Ricerca nei PDF selezionati'));
  assert.equal(view.titleFor(run, 'general'), 'Ricerca nelle pagine di un PDF');
  const [journey] = journeyPaths(model, discoverOperations(model, false, run)[0]);
  assert.match(journey.steps[0].action, /avvia il caricamento del PDF/);
  assert.match(journey.steps[1].action, /restituisce il lettore del PDF/);
  assert.match(journey.steps[2].action, /Estrae il testo della pagina/);
  assert.ok(journey.steps.some(step => /Uniforma il testo/.test(step.action)));
});

test('describes the handoff from transcription to a command without relying on function names', () => {
  const model = analyze(ts, [{ path: 'src/voice.ts', text: `
    import { invoke } from '@tauri-apps/api/core';
    function classify(phrase: string) { return { kind: phrase ? 'name' : 'unknown' }; }
    async function perform(phrase: string) {
      const selected = classify(phrase);
      switch (selected.kind) {
        case 'name': console.log(phrase); break;
        case 'unknown': console.log('Comando non riconosciuto');
      }
      return selected.kind !== 'unknown';
    }
    export async function listen() {
      while (true) {
        const words = await invoke<string>('test_microphone');
        if (!await perform(words)) break;
      }
    }` }], { semanticAreas: true });
  const listen = model.nodes.find(node => node.name === 'listen');
  const handler = model.nodes.find(node => node.name === 'perform');
  const [journey] = journeyPaths(model, discoverOperations(model, false, listen)[0]);
  const handoff = journey.steps.find(step => step.edges.some(ref => ref.from === listen && ref.to === handler));
  assert.match(handoff.action, /interpreta la frase trascritta.*interrompe il ciclo di ascolto/);
  assert.match(handler.behavior.summary, /cercare un documento per nome/);
  assert.ok(journey.steps.some(step => /L’esito del comando decide/.test(step.action)));
});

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

test('keeps React create and delete flows distinct across mounted routers and documents only resolved operations', () => {
  const model = analyze(ts, [
    { path: 'src/ui/Create.jsx', text: `import axios from 'axios';
      import { notify, reportError } from './messages';
      export function Create() {
        function save() { axios.post('/api/books', {}).then(notify).catch(reportError); }
        return <><h1>Create book</h1><button onClick={save}>Save</button></>;
      }` },
    { path: 'src/ui/Delete.jsx', text: `import axios from 'axios';
      export function Delete({ id }) {
        return <><h1>Delete book</h1><button onClick={() => axios.delete(\`/api/books/\${id}\`)}>Delete</button></>;
      }` },
    { path: 'src/ui/messages.js', text: 'export function notify() {} export function reportError() {}' },
    { path: 'src/server.js', text: "import api from './api.js'; app.use('/api', api);" },
    { path: 'src/api.js', text: "import books from './books.js'; router.use('/books', books); export default router;" },
    { path: 'src/books.js', text: `import { create, remove } from './store.js';
      router.post('/', (req, res) => res.status(201).json(create()));
      router.delete('/:id', (req, res) => res.json(remove(req.params.id)));
      export default router;` },
    { path: 'src/store.js', text: 'export function create() { return {}; } export function remove(id) { return id; }' },
  ], {
    readme: {
      path: 'README.md',
      text: '# Library\n\nManage the books available from a shared library.\n\n## Register a new book\nPOST /api/books\n\n![Delete book](delete.png)\n\n## Unimplemented\nPATCH /api/books/{id}',
    },
  });
  const [create, remove] = discoverOperations(model, false);
  assert.deepEqual(discoverOperations(model, false).map(item => item.route), ['POST /api/books', 'DELETE /api/books/:id']);
  assert.equal(model.context.summary.line, 3);
  assert.equal(create.title, 'Aggiunta di un libro');
  assert.equal(create.documentation.label, 'Register a new book');
  assert.equal(create.documentation.line, 6);
  assert.equal(remove.title, 'Eliminazione di un libro');
  assert.equal(remove.documentation.line, 8);
  assert.equal(create.evidence.path, 'src/ui/Create.jsx');
  assert.equal(remove.evidence.path, 'src/ui/Delete.jsx');
  assert.deepEqual(remove.routeMounts.map(mount => mount.from.path), ['src/server.js', 'src/api.js']);
  assert.match(create.refs[0].text, /onClick/);
  assert.ok(create.refs.some(ref => ref.phase === 'request' && ref.to.name === 'create'));
  assert.ok(create.refs.some(ref => ref.phase === 'response' && ref.to.name === 'reportError' && /rifiutata/.test(ref.text)));
  assert.ok(remove.refs.some(ref => ref.phase === 'request' && ref.to.name === 'remove'));
  assert.ok(!remove.refs.some(ref => ref.to.name === 'create'));
});

test('names collection, single-item and root HTTP operations by purpose', () => {
  const model = analyze(ts, [{ path: 'src/server.js', text: `
    app.get('/', (req, res) => res.send('Welcome to the library'));
    app.get('/books', (req, res) => res.json([]));
    app.get('/books/:id', (req, res) => res.json({ id: req.params.id }));
    app.get('/products/:id', (req, res) => res.json({ id: req.params.id }));
  ` }]);
  const operations = discoverOperations(model, false);
  assert.deepEqual(operations.map(item => item.title), [
    'Messaggio di benvenuto', 'Elenco dei libri', 'Lettura di un libro', 'Lettura di un prodotto',
  ]);
  assert.equal(operations[2].route, 'GET /books/:id');
  assert.equal(operations[2].requestPurpose, 'consultare il libro selezionato');
});

test('follows a React event through service calls and an imported Axios instance to an Express controller', () => {
  const model = analyze(ts, [
    { path: 'src/ui/Screen.jsx', text: `import { book as reserve } from '../services/index';
      export function Screen() {
        const click = () => reserve().then(showConfirmation);
        return <><h1>Prenota libro</h1><button onClick={click}>Prenota</button></>;
      }
      function showConfirmation() {}` },
    { path: 'src/services/index.ts', text: "export { reserveBook as book } from './books';" },
    { path: 'src/services/books.ts', text: `import { client as api } from '../http/client';
      import { runtime } from '../http/client';
      export function reserveBook() { return sendBooking(); }
      function sendBooking() { return api.post('reservations', { id: 1 }); }
      export function unknownBase() { return runtime.post('/reservations'); }
      export function absoluteUrl() { return api.delete('https://api.example.test/reservations/2'); }` },
    { path: 'src/http/config.ts', text: "export const prefix = 'https://api.example.test/v1/';" },
    { path: 'src/http/client.ts', text: `import axios from 'axios';
      import { prefix as baseURL } from './config';
      export const client = axios.create({ baseURL });
      export const runtime = axios.create({ baseURL: getRuntimeBase() });` },
    { path: 'src/server.js', text: "import router from './routes.js'; app.use('/v1', router);" },
    { path: 'src/routes.js', text: `import * as controller from './controller.js';
      const handleReservation = controller.createReservation;
      router.post('/reservations', handleReservation);
      export default router;` },
    { path: 'src/controller.js', text: `import { insert } from './store.js';
      export function createReservation(req, res) { return res.status(201).json(insert(req.body.id)); }` },
    { path: 'src/store.js', text: 'export function insert(id) { return { id }; }' },
  ]);
  const [reservation] = discoverOperations(model, false);
  assert.equal(reservation.title, 'Prenota libro');
  assert.equal(reservation.route, 'POST /v1/reservations');
  assert.equal(reservation.evidence.path, 'src/ui/Screen.jsx');
  assert.equal(reservation.evidenceLine, 4);
  assert.equal(reservation.clientConfig.node.path, 'src/http/client.ts');
  assert.equal(reservation.clientConfig.line, 3);
  assert.deepEqual(reservation.refs.filter(ref => ref.phase === 'request').map(ref => ref.to.name),
    ['click', 'reserveBook', 'sendBooking', 'createReservation', 'insert']);
  assert.ok(reservation.refs.some(ref => ref.phase === 'response' && ref.source.path === 'src/controller.js' && ref.text.includes('201')));
  assert.deepEqual(reservation.refs.filter(ref => ref.phase === 'response').slice(-3).map(ref => ref.to.name),
    ['reserveBook', 'click', 'showConfirmation']);
  assert.deepEqual(model.interactions.filter(event => event.kind === 'client').map(event => event.path),
    ['/v1/reservations', '/reservations/2']);
  assert.doesNotThrow(() => structuredClone(model));
});

test('filters area and component edges independently and preserves operation arrows inside an area', () => {
  const model = analyze(ts, demo);
  const graph = createGraphView(model, demoConcepts);
  const overview = graph.layout(model.root, 'specific', undefined, 'both');
  const [operation] = discoverOperations(model, true);
  const areas = graph.layout(model.root, 'general', operation, 'areas');
  const components = graph.layout(model.root, 'general', operation, 'components');
  const pairs = edges => [...edges].flatMap(([from, targets]) => [...targets].map(to => [from.name, to.name]));
  assert.ok(pairs(overview.edges).length > 0);
  assert.ok(pairs(overview.componentLinks.edges).length > 0);
  assert.equal(areas.componentLinks, false);
  assert.deepEqual(pairs(components.edges), []);
  assert.ok(pairs(components.componentLinks.edges).some(([from, to]) => from === 'creaPrenotazione' && to === 'verificaDisponibilita'));
  assert.ok(pairs(components.componentLinks.responseEdges).some(([from, to]) => from === 'leggiPosti' && to === 'creaPrenotazione'));
});

test('offers both booking outcomes with the same links and different source returns', () => {
  const model = analyze(ts, demo);
  const [operation] = discoverOperations(model, true);
  const [rejected, accepted] = journeyPaths(model, operation);
  assert.deepEqual(rejected.steps.map(step => step.edges.length), [1, 1, 2, 1, 1]);
  assert.deepEqual(accepted.steps.map(step => step.edges), rejected.steps.map(step => step.edges));
  for (const path of [rejected, accepted]) {
    const { source, line } = path.steps.at(-1);
    assert.ok(model.files.get(source.path).split('\n')[line - 1].includes(path.outcome));
  }
});

test('separates imported HTTP paths at a guard clause and pairs client handlers with the status', () => {
  const model = analyze(ts, [
    { path: 'src/ui/request.js', text: `import axios from 'axios';
      export function reserve() { return axios.post('/reserve').then(confirm).catch(reject); }
      function confirm() {}
      function reject() {}` },
    { path: 'src/server.js', text: `import { save } from './store.js';
      app.post('/reserve', (req, res) => {
        if (!req.body.id) return res.sendStatus(400);
        save(req.body.id);
        return res.sendStatus(201);
      });` },
    { path: 'src/store.js', text: 'export function save(id) { return id; }' },
  ]);
  const [operation] = discoverOperations(model, false);
  const [rejected, accepted] = journeyPaths(model, operation);
  const targets = path => path.steps.flatMap(step => step.edges.map(ref => ref.to.name));
  assert.equal(rejected.outcome, 'Dati non validi');
  assert.ok(targets(rejected).includes('reject'));
  assert.ok(!targets(rejected).includes('confirm'));
  assert.ok(!targets(rejected).includes('save'));
  assert.equal(accepted.outcome, 'Creazione riuscita');
  assert.ok(targets(accepted).includes('confirm'));
  assert.ok(targets(accepted).includes('save'));
  assert.ok(!targets(accepted).includes('reject'));
});

test('describes a click, request and model write in plain language while keeping their source lines', () => {
  const model = analyze(ts, [
    { path: 'src/ui/Books.jsx', text: `import axios from 'axios';
      export function Books() {
        function handleSaveBook() { return axios
          .post('/books', {}); }
        return <button onClick={handleSaveBook}>Save</button>;
      }` },
    { path: 'src/server.js', text: `import { Book } from './bookModel.js';
      app.post('/books', async (req, res) => {
        const book = await Book.create(req.body);
        return res.status(201).send(book);
      });` },
    { path: 'src/bookModel.js', text: "import mongoose from 'mongoose'; export const Book = mongoose.model('Book', {});" },
  ]);
  const [operation] = discoverOperations(model, false);
  const [path] = journeyPaths(model, operation);
  assert.deepEqual(path.steps.slice(0, 3).map(step => step.action), [
    'L’utente preme «Save» per salvare il nuovo libro.',
    'La pagina invia al server i dati del nuovo libro per salvarlo.',
    'Il server salva il nuovo libro nel database.',
  ]);
  assert.deepEqual(path.steps.slice(0, 3).map(step => step.line), [5, 4, 3]);
});

test('offers separate return paths for a selected function in an imported project', () => {
  const model = analyze(ts, [{ path: 'src/booking.ts', text: `export function reserve(available: boolean) {
    if (available) return accept();
    return reject();
  }
  function accept() { return 'accepted'; }
  function reject() { return 'rejected'; }` }]);
  const [operation] = discoverOperations(model, false);
  const [accepted, rejected] = journeyPaths(model, operation);
  const calls = path => path.steps.flatMap(step => step.edges).filter(edge => edge.phase === 'request').map(edge => edge.to.name);
  assert.deepEqual(calls(accepted), ['accept']);
  assert.deepEqual(calls(rejected), ['reject']);
});

