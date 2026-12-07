import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

function serverAddress(child) {
  return new Promise((resolve, reject) => {
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk;
      const address = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) resolve(address);
    });
    child.once('error', reject);
    child.once('exit', code => reject(new Error('The server stopped before reporting its address (exit ' + code + ').')));
  });
}

test('configures the graph, follows the booking journey and explores an imported project', { timeout: 45_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'clearcode-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(join(folder, 'count.ts'), 'export function double(n: number) { return n * 2; }');
  await writeFile(join(folder, 'README.md'), '# Count\n\nThis project doubles the numbers it receives.');

  const server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => server.kill());
  const baseUrl = await serverAddress(server);

  const browser = await chromium.launch({
    executablePath: process.env.CLEARCODE_CHROMIUM_PATH,
    args: process.env.CLEARCODE_CHROMIUM_SINGLE_PROCESS === '1' ? ['--single-process', '--in-process-gpu'] : [],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const { moveTo, quadraticCurveTo, clearRect } = CanvasRenderingContext2D.prototype;
    let start;
    window.journeyArrowLengths = [];
    window.projectArrows = [];
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.id === 'graph') window.projectArrows = [];
      return clearRect.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.moveTo = function (x, y) {
      if (this.canvas.id === 'journey-graph' || this.canvas.id === 'graph') start = [x, y];
      return moveTo.call(this, x, y);
    };
    CanvasRenderingContext2D.prototype.quadraticCurveTo = function (cx, cy, x, y) {
      if (this.canvas.id === 'journey-graph' && start) {
        window.journeyArrowLengths.push(Math.hypot(x - start[0], y - start[1]));
      }
      if (this.canvas.id === 'graph' && start) {
        window.projectArrows.push({ x: (start[0] + 2 * cx + x) / 4, y: (start[1] + 2 * cy + y) / 4 });
      }
      return quadraticCurveTo.call(this, cx, cy, x, y);
    };
  });

  await page.goto(baseUrl + '/');
  await page.getByRole('button', { name: 'Scopri di più' }).hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#tour-next .cta-label .cta-hover')).opacity === '1');
  await page.goto(baseUrl + '/workspace');
  await page.locator('#nodes button').first().waitFor();
  await page.getByRole('button', { name: 'Apri progetto', exact: true }).hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#open-project .cta-label .cta-hover')).opacity === '1');
  await page.locator('#command-trigger').click();
  const quickActions = page.getByRole('dialog', { name: 'Azioni rapide' });
  const search = quickActions.getByRole('searchbox');
  await search.fill('cartella');
  await quickActions.getByRole('button', { name: 'Apri cartella' }).waitFor();
  await search.press('Escape');
  await quickActions.waitFor({ state: 'hidden' });
  await page.keyboard.press('Control+k');
  await search.waitFor();
  assert.equal(await search.inputValue(), '');
  await search.press('Escape');
  await page.locator('#view-tools > summary').click();
  await page.getByRole('button', { name: 'Modifica visualizzazione' }).click();
  const settings = page.getByRole('dialog', { name: 'Visualizzazione del grafo' });
  await settings.getByLabel('Livello di dettaglio').selectOption('specific');
  await settings.getByLabel('Collegamenti', { exact: true }).selectOption('both');
  await settings.getByRole('button', { name: 'Applica' }).click();
  await page.locator('#nodes').getByRole('button', { name: 'prenota.ts' }).waitFor();
  await page.locator('#operation').selectOption('booking');
  await page.locator('#nodes').getByRole('button', { name: 'leggiPosti', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Apri il punto di ingresso' }).click();
  await page.locator('#nodes').getByRole('button', { name: 'leggiPosti', exact: true }).waitFor();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Segui una prenotazione' }).click();
  const journey = page.getByRole('dialog', { name: 'Percorso di una prenotazione' });
  const graph = journey.locator('canvas');
  await journey.getByText('Passo 1 di 5').waitFor();
  assert.equal(await graph.getAttribute('aria-description'), '1 collegamento mostrato');
  await page.waitForFunction(() => {
    const lengths = window.journeyArrowLengths;
    return new Set(lengths).size >= 12 && lengths.at(-1) > lengths[0] * 4;
  });
  assert.equal(await journey.locator('.highlight').textContent(), '4  return creaPrenotazione(postiRichiesti);');
  assert.ok((await journey.boundingBox()).height >= page.viewportSize().height - 1);
  const next = journey.getByRole('button', { name: 'Avanti' });
  await next.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await next.click();
  await journey.getByText('Passo 3 di 5').waitFor();
  assert.equal(await graph.getAttribute('aria-description'), '4 collegamenti mostrati');
  await journey.getByText('leggiPosti → creaPrenotazione → verificaDisponibilita').waitFor();
  await next.click();
  await next.click();
  await journey.getByText('Passo 5 di 5').waitFor();
  assert.equal(await graph.getAttribute('aria-description'), '6 collegamenti mostrati');
  assert.match(await journey.locator('.highlight').textContent(), /Posti insufficienti/);
  assert.ok(await next.isDisabled());
  await journey.getByRole('button', { name: 'Indietro' }).click();
  await journey.getByText('Passo 4 di 5').waitFor();
  await journey.getByLabel('Esito').selectOption({ label: 'Accettata · 2 posti richiesti' });
  await journey.getByText('L’utente chiede due posti.').waitFor();
  assert.equal(await graph.getAttribute('aria-description'), '1 collegamento mostrato');
  for (let step = 1; step < 5; step++) await next.click();
  assert.match(await journey.locator('.highlight').textContent(), /Prenotazione accettata/);
  await page.keyboard.press('Escape');
  await journey.waitFor({ state: 'hidden' });
  await page.locator('#nodes').getByRole('button', { name: 'leggiPosti', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Modifica visualizzazione' }).click();
  await settings.getByLabel('Livello di dettaglio').selectOption('general');
  await settings.getByRole('button', { name: 'Applica' }).click();
  await page.getByRole('button', { name: 'Segui una prenotazione' }).click();
  assert.equal(await journey.locator('#journey-location').textContent(), 'Interfaccia');
  assert.equal(await journey.locator('#journey-link').textContent(), '');
  assert.match(await journey.locator('.highlight').textContent(), /creaPrenotazione/);
  await page.keyboard.press('Escape');
  await page.locator('#folder').setInputFiles(folder);
  await page.getByRole('heading', { name: /^clearcode-test-/ }).waitFor();
  await page.getByText('This project doubles the numbers it receives.').waitFor();
  await page.locator('#workspace-resources > summary').click();
  await page.getByRole('button', { name: 'Apri guida' }).click();
  await page.locator('#report').getByRole('heading', { name: 'Cosa permette di fare' }).waitFor();
  assert.doesNotMatch(await page.locator('#report').innerText(), /This project doubles/);
  await page.getByRole('button', { name: 'Chiudi guida' }).click();
  await page.locator('#operation').selectOption('function-0');
  await page.getByRole('button', { name: 'Segui il percorso' }).click();
  await page.getByRole('dialog', { name: 'Double' }).getByText('Passo 1 di 1').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Apri il punto di ingresso' }).click();
  assert.match(await page.locator('#inspector').innerText(), /function double/);

  await page.getByRole('button', { name: 'Apri guida' }).click();
  await page.locator('#report').getByRole('heading', { name: 'Double', exact: true }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Esporta PDF' }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /Double\.pdf$/);
  const pdf = await readFile(await download.path());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdf.toString(), /Come si svolge/);
  await page.getByRole('button', { name: 'Segui da qui' }).click();
  await page.locator('#report').getByRole('heading', { name: 'Da double', exact: true }).waitFor();

  const paths = await mkdtemp(join(tmpdir(), 'clearcode-paths-'));
  t.after(() => rm(paths, { recursive: true, force: true }));
  await writeFile(join(paths, 'Spinner.jsx'), `export default function Spinner() {
    return <span className="animate-spin" />;
  }`);
  await writeFile(join(paths, 'Home.jsx'), `import Spinner from './Spinner.jsx';
    import axios from 'axios';
    import { useState } from 'react';
    export default function Home({ title, author, publishYear }) {
      const [loading, setWaiting] = useState(false);
      function actionFromPage() {
        const data = { title, author, publishYear };
        setWaiting(true);
        return axios.post('/books', data).then(() => setWaiting(false)).catch(() => setWaiting(false));
      }
      return loading ? <Spinner /> : <button onClick={actionFromPage}>Save</button>;
    }`);
  await writeFile(join(paths, 'client.js'), `import axios from 'axios';
    export function save() { return axios.post('/save', {}).catch(reportFailure); }
    function reportFailure() { showMessage(); }
    function showMessage() {
      const message = 'Salvataggio non riuscito';
      console.error(message);
      console.info('Fine gestione');
    }`);
  await writeFile(join(paths, 'server.js'), `app.post('/save', (req, res) => {
    if (!req.body.id) return res.sendStatus(500);
    return res.sendStatus(201);
  });
  app.get('/', (req, res) => res.send('Welcome to the library'));
  app.get('/books', (req, res) => res.json([]));
  app.post('/books', (req, res) => res.status(201).json(req.body));
  app.get('/books/:id', (req, res) => res.json({ id: req.params.id }));`);
  await page.locator('#folder').setInputFiles(paths);
  await page.locator('#project').filter({ hasText: /^clearcode-paths-/ }).waitFor();
  await page.locator('#nodes').getByRole('button', { name: 'Indicatore di caricamento' }).click();
  const inspector = page.locator('#inspector');
  await inspector.getByRole('heading', { name: 'Indicatore di caricamento' }).waitFor();
  await inspector.getByText('Cos’è', { exact: true }).waitFor();
  await inspector.getByText('Cosa fa', { exact: true }).waitFor();
  await inspector.getByText('A cosa serve', { exact: true }).waitFor();
  await inspector.getByRole('heading', { name: 'Compare in' }).waitFor();
  await inspector.getByRole('button', { name: 'Pagina iniziale' }).click();
  await inspector.getByRole('heading', { name: 'Pagina iniziale' }).waitFor();
  await inspector.getByRole('button', { name: 'Indicatore di caricamento' }).click();
  await inspector.getByRole('button', { name: 'Apri il codice' }).click();
  assert.match(await inspector.locator('.code').innerText(), /animate-spin/);
  await page.locator('#operation').selectOption('post /books');
  await page.locator('#nodes').getByRole('button', { name: 'Invio per aggiungere un libro', exact: true }).click();
  await inspector.getByRole('heading', { name: 'Invio per aggiungere un libro', exact: true }).waitFor();
  await inspector.getByText('Raccoglie titolo, autore e anno di pubblicazione e li invia al server. Nel frattempo segnala che l’operazione è in corso.').waitFor();
  await inspector.getByRole('heading', { name: 'Avviato da' }).waitFor();
  await inspector.getByRole('heading', { name: 'Invia la richiesta a' }).waitFor();
  await inspector.getByRole('heading', { name: 'Se la richiesta fallisce' }).waitFor();
  await inspector.getByRole('button', { name: 'Gestione dell’errore', exact: true }).click();
  await inspector.getByRole('heading', { name: 'Gestione dell’errore', exact: true }).waitFor();
  await inspector.getByText('L’app disattiva l’indicatore di caricamento.').waitFor();
  const operationOptions = await page.locator('#operation option').allTextContents();
  for (const title of ['Messaggio di benvenuto', 'Elenco dei libri', 'Lettura di un libro']) {
    assert.ok(operationOptions.includes(title));
  }
  assert.ok(operationOptions.every(title => !/\b(?:GET|POST)\b|\//.test(title)));
  await page.locator('#operation').selectOption('get /books/:id');
  await inspector.getByRole('heading', { name: 'Lettura di un libro' }).waitFor();
  const request = inspector.locator('details').filter({ hasText: 'Richiesta HTTP' });
  assert.ok(!await request.getByText('GET /books/:id', { exact: true }).isVisible());
  await request.getByText('Richiesta HTTP', { exact: true }).click();
  await request.getByText('Richiesta GET per consultare il libro selezionato.', { exact: true }).waitFor();
  await request.getByText('GET /books/:id', { exact: true }).waitFor();
  await page.locator('#operation').selectOption('post /save');
  await page.getByRole('button', { name: 'Segui il percorso' }).click();
  const path = page.locator('#journey');
  await path.getByLabel('Esito').selectOption({ label: 'Problema sul server' });
  const errorLink = path.getByRole('button', { name: 'Esplora la gestione dell’errore' });
  await path.getByRole('button', { name: 'Avanti' }).click();
  await path.getByRole('button', { name: 'Avanti' }).click();
  const originProgress = await path.locator('#journey-progress').textContent();
  await errorLink.click();
  await path.getByRole('heading', { name: 'Gestione dell’errore' }).waitFor();
  await path.getByRole('button', { name: 'Esplora questo passaggio' }).click();
  await path.getByRole('heading', { name: 'Dettaglio del passaggio' }).waitFor();
  assert.match(await path.locator('#journey-code').textContent(), /Fine gestione/);
  const back = path.getByRole('button', { name: 'Torna al percorso precedente' });
  await back.click();
  await path.getByRole('heading', { name: 'Gestione dell’errore' }).waitFor();
  await back.click();
  assert.equal(await path.locator('#journey-progress').textContent(), originProgress);
  assert.equal(await path.getByLabel('Esito').inputValue(), '0');
  assert.ok(await errorLink.evaluate(link => link === document.activeElement));
  await page.keyboard.press('Escape');

  await page.locator('#recent-projects > summary').click();
  await page.locator('#recent-list').getByRole('button', { name: /^clearcode-test-/ }).click();
  await page.locator('#project').filter({ hasText: /^clearcode-test-/ }).waitFor();
  await page.locator('#operation').selectOption('function-0');
  await page.getByRole('button', { name: 'Apri il punto di ingresso' }).click();
  await inspector.locator('.highlight').waitFor();
  await page.reload();
  await page.locator('#project').filter({ hasText: /^clearcode-test-/ }).waitFor();
  assert.equal(await page.locator('#operation').inputValue(), 'function-0');
  assert.match(await inspector.locator('.highlight').innerText(), /function double/);

  await page.keyboard.press('Control+k');
  await search.fill('Apri demo');
  await search.press('Enter');
  await page.locator('#project').filter({ hasText: 'Prenotazione di posti' }).waitFor();
  await page.keyboard.press('Control+k');
  await search.fill('prenota.ts');
  await quickActions.getByRole('button', { name: /^prenota\.ts File/ }).waitFor();
  await search.fill('inviaRichiesta');
  await search.press('Enter');
  await inspector.getByRole('heading', { name: 'inviaRichiesta' }).waitFor();
  assert.match(await inspector.locator('.highlight').innerText(), /function inviaRichiesta/);
  await inspector.getByRole('button', { name: 'Metti a fuoco' }).click();
  assert.match(await page.locator('#focus-status').innerText(), /Livello 1/);
  assert.equal(await page.locator('#nodes button').count(), 2);
  const arrowPoint = await page.evaluate(() => window.projectArrows[0]);
  await page.locator('#graph').click({ position: arrowPoint });
  const edge = page.getByRole('dialog', { name: 'Dettagli della freccia' });
  await edge.getByText('Chiamata · Risolto nel sorgente').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Espandi di un livello' }).click();
  assert.match(await page.locator('#focus-status').innerText(), /Livello 2/);
  assert.equal(await page.locator('#nodes button').count(), 4);
  await page.locator('#edge-browser > summary').click();
  await page.locator('#edge-list').getByRole('button', { name: 'inviaRichiesta → creaPrenotazione' }).click();
  await edge.getByText('Chiamata · Risolto nel sorgente').waitFor();
  await edge.getByRole('button', { name: 'interfaccia/prenota.ts:4' }).click();
  assert.match(await inspector.locator('.highlight').innerText(), /return creaPrenotazione/);
  await inspector.getByRole('button', { name: 'Metti a fuoco' }).click();
  await page.getByRole('button', { name: 'Esci dalla vista focalizzata' }).click();
  assert.ok(!await page.locator('#focus-controls').isVisible());

  await page.locator('#language').selectOption('en');
  await page.getByRole('heading', { name: 'Seat reservations' }).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.locator('#nodes').getByRole('button', { name: 'Reservation', exact: true }).click();
  await page.getByRole('heading', { name: 'Reservation', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Follow a reservation' }).click();
  const englishJourney = page.getByRole('dialog', { name: 'Reservation walkthrough' });
  await englishJourney.getByRole('button', { name: 'Next', exact: true }).click();
  await englishJourney.getByText('The service receives the request. createReservation calls readSeats on line 5.').waitFor();
  assert.match(await englishJourney.locator('.highlight').innerText(), /availableSeats = readSeats\(\)/);
  await englishJourney.getByRole('button', { name: 'Close walkthrough' }).click();
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox').fill('createReservation');
  await page.getByRole('searchbox').press('Enter');
  await inspector.getByRole('heading', { name: 'createReservation', exact: true }).waitFor();
  await inspector.getByRole('button', { name: 'Focus on this node' }).click();
  await page.locator('#edge-browser > summary').click();
  await page.locator('#edge-list').getByRole('button', { name: 'createReservation → readSeats', exact: true }).click();
  const englishEdge = page.getByRole('dialog', { name: 'Connection details' });
  await englishEdge.getByText('createReservation calls readSeats on line 5.', { exact: true }).waitFor();
  await englishEdge.getByRole('button', { name: 'Close connection details' }).click();
  await page.locator('#operation').selectOption('booking');
  await page.locator('#workspace-resources > summary').click();
  await page.getByRole('button', { name: 'Open guide', exact: true }).click();
  await page.locator('#report').getByText(/createReservation calls readSeats on line 5/).first().waitFor();
  const englishExport = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click();
  const englishPdf = await readFile(await (await englishExport).path(), 'utf8');
  assert.match(englishPdf, /createReservation calls readSeats on line 5/);
  await page.locator('#recent-projects > summary').click();
  await page.locator('#recent-list').getByRole('button', { name: /^clearcode-test-/ }).click();
  await inspector.locator('.highlight').waitFor();
  assert.match(await inspector.locator('.highlight').innerText(), /function double/);
  await page.goto(baseUrl + '/');
  await page.getByRole('heading', { name: 'Understand the code.' }).waitFor();
  await page.locator('#language').selectOption('it');
  await page.getByRole('heading', { name: 'Capisci il codice.' }).waitFor();
  assert.deepEqual(errors, []);
});

