import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';

test('packaged Windows app keeps the fullscreen settings close button clickable', { timeout: 60_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'clearcode-desktop-test-'));
  let app;
  t.after(async () => {
    try { await app?.close(); }
    finally { await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
  });
  app = await electron.launch({
    executablePath: resolve(process.env.CLEARCODE_DESKTOP_TEST_EXE ?? 'dist/ClearCode-win32-x64/ClearCode.exe'),
    args: ['--user-data-dir=' + profile],
    timeout: 15_000,
  });
  const page = await app.firstWindow({ timeout: 15_000 });
  page.setDefaultTimeout(7_500);
  await page.locator('#nodes button').first().waitFor({ state: 'attached' });
  await page.locator('html:not([data-startup]) #graph').waitFor();
  assert.equal(page.url(), 'clearcode://app/workspace');
  await page.locator('#graph-fullscreen').click();
  await page.locator('.graph-immersive').waitFor();
  await page.waitForFunction(() => document.fullscreenElement?.classList.contains('graph-immersive'));
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.locator('#immersive-settings').click();
    const close = page.locator('#graph-settings [data-close]');
    await close.waitFor();
    const bounds = await close.boundingBox();
    assert.ok(bounds, 'the settings close button is visible');
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.locator('#immersive-settings-layer').waitFor({ state: 'hidden' });
  }
  await page.locator('#immersive-settings').click();
  await page.locator('#region-shape').selectOption('box');
  await page.locator('#immersive-settings-layer').click({ position: { x: 8, y: 8 } });
  await page.locator('#graph-settings-confirm').waitFor();
  await page.locator('#graph-settings-discard').click();
  await page.locator('#immersive-settings-layer').waitFor({ state: 'hidden' });
});
