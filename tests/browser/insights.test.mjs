import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { readAppAsset } from '../../app-assets.mjs';

test('opens impact evidence and compares two local revision folders', { timeout: 45_000 }, async t => {
  const server = createServer(async (request, response) => {
    const { status, headers, body } = await readAppAsset(request.url, request.method);
    response.writeHead(status, headers).end(body);
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const browser = await chromium.launch({ executablePath: process.env.CLEARCODE_CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/workspace');
  await page.locator('#nodes button').first().waitFor({ state: 'attached' });
  const fixture = name => fileURLToPath(new URL('../fixtures/' + name, import.meta.url));
  await page.locator('#folder').setInputFiles(fixture('monorepo'));
  await page.getByRole('heading', { name: 'monorepo', exact: true }).waitFor();
  await page.keyboard.press('Control+k');
  await page.locator('#command-search').fill('calculate');
  await page.locator('#command-results button').first().click();
  await page.getByRole('button', { name: 'Analisi d’impatto', exact: true }).click();
  await page.locator('#impact').getByRole('button', { name: /checkout · apps\/web\/src\/checkout.ts/ }).waitFor();
  await page.locator('#impact').getByRole('button', { name: /checkout total/ }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.locator('#command-search').fill('Confronta revisioni');
  await page.locator('#command-results button').first().click();
  await page.locator('#revision-before').setInputFiles(fixture('revision-before'));
  await page.locator('#revision-after').setInputFiles(fixture('revision-after'));
  await page.getByRole('button', { name: 'Confronta', exact: true }).click();
  await page.getByText('Confronto completato.', { exact: true }).waitFor();
  assert.match(await page.locator('#revision-results').innerText(), /Aggiunto · tax/);
  assert.match(await page.locator('#revision-results').innerText(), /Rimosso · legacy/);

  const analysis = await page.evaluate(async () => {
    const { analyzeFiles } = await import('/src/import/analyze-files.mjs');
    const files = [{ path: 'sample.ts', text: 'export function first() { return 1; }' }];
    const controller = new AbortController();
    const interrupted = [];
    const error = await analyzeFiles(files, undefined, controller.signal, [], value => {
      interrupted.push(value);
      controller.abort();
    }).then(() => null, reason => reason.name);
    const progress = [];
    const result = await analyzeFiles(files, undefined, new AbortController().signal, [], value => progress.push(value));
    return { error, interrupted, progress, names: result.nodes.map(node => node.name) };
  });
  assert.equal(analysis.error, 'AbortError');
  assert.deepEqual(analysis.interrupted, [15]);
  assert.deepEqual(analysis.progress, [15, 40, 90]);
  assert.ok(analysis.names.includes('first'));
});
