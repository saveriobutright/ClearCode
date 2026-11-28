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

test('imports a project folder, explores an operation and exports its PDF', { timeout: 35_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'clearcode-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(join(folder, 'count.ts'), 'export function double(n: number) { return n * 2; }');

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

  await page.goto(baseUrl);
  await page.locator('#nodes button').first().waitFor();
  await page.locator('#folder').setInputFiles(folder);
  await page.getByRole('heading', { name: /^clearcode-test-/ }).waitFor();
  await page.locator('#operation').selectOption('function-0');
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
  assert.deepEqual(errors, []);
});

