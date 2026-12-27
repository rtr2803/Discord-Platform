import { test, expect } from '@playwright/test';
test('device journal persists notes/images, locks, restores offline, and never submits them to a cloud endpoint', async ({
  page,
  context,
}) => {
  const outside: string[] = [];
  context.on('request', (r) => {
    const u = new URL(r.url());
    if (
      u.origin !== 'http://127.0.0.1:5173' ||
      u.search ||
      !/^\/(device\.html|device-sw\.js|assets\/[\w.-]+|fonts\/[\w.-]+)$/.test(u.pathname) ||
      ['POST', 'PUT', 'PATCH'].includes(r.method()) ||
      u.pathname.startsWith('/api/') ||
      r.url().includes('private-sentinel') ||
      r.postData()?.includes('private-sentinel')
    )
      outside.push(r.method() + ' ' + u.pathname);
  });
  const pass = 'a local test passphrase only';
  await page.goto('/device.html#journal');
  await page.locator('input[name=pass]').fill(pass);
  await page.getByLabel('Confirm passphrase').fill(pass);
  await page.getByRole('button', { name: 'Create encrypted journal' }).click();
  await expect(page.getByText('Your journal is ready.')).toBeVisible();
  await page.getByRole('button', { name: 'Notes & reviews' }).click();
  await page.getByLabel('Private note').fill('private-sentinel-note');
  await page.getByRole('button', { name: 'Save locally' }).click();
  await expect(page.getByText('private-sentinel-note', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Screenshots', exact: true }).click();
  await page.getByLabel('Add screenshot').setInputFiles({
    name: 'private-sentinel-image.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByAltText('private-sentinel-image.png')).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Encrypted backup', exact: true }).click();
  const backup = await dl;
  const path = await backup.path();
  expect(path).toBeTruthy();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Unlock your journal' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore an encrypted backup' }).click();
  await page.getByLabel('Encrypted backup file').setInputFiles(path!);
  await page.locator('input[name=pass]').fill(pass);
  await page.getByRole('checkbox', { name: 'Replace the existing local vault' }).check();
  await page.getByRole('button', { name: 'Verify and restore' }).click();
  await expect(page.getByRole('button', { name: 'Notes & reviews' })).toBeVisible();
  await page.getByRole('button', { name: 'Notes & reviews' }).click();
  await expect(page.getByText('private-sentinel-note', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Screenshots', exact: true }).click();
  await expect(page.getByAltText('private-sentinel-image.png')).toBeVisible();
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByAltText('private-sentinel-image.png')).toHaveCount(0);
  expect(outside).toEqual([]);
});
test('private risk sizing functions without any member session', async ({ page }) => {
  await page.goto('/device.html#risk');
  for (const [key, n] of Object.entries({
    balance: 10000,
    risk: 1,
    entry: 100,
    stop: 97,
    target: 106,
    tickSize: 1,
    tickValue: 10,
    step: 0.1,
  }))
    await page.locator(`input[name="${key}"]`).fill(String(n));
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText('Calculated results')).toBeVisible();
  await expect(page.getByText('3.30', { exact: true })).toBeVisible();
});
import { chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('encrypted notes remain available after a full browser process restart', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'oph-device-test-')),
    options = {
      headless: true,
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
    pass = 'temporary browser test phrase';
  let c = await chromium.launchPersistentContext(profile, options);
  try {
    let p = await c.newPage();
    await p.goto('http://127.0.0.1:5173/device.html#journal');
    await p.locator('input[name=pass]').fill(pass);
    await p.getByLabel('Confirm passphrase').fill(pass);
    await p.getByRole('button', { name: 'Create encrypted journal' }).click();
    await p.getByRole('button', { name: 'Notes & reviews' }).click();
    await p.getByLabel('Private note').fill('restart persistence marker');
    await p.getByRole('button', { name: 'Save locally' }).click();
    await expect(p.getByText('restart persistence marker', { exact: true })).toBeVisible();
    await c.close();
    c = await chromium.launchPersistentContext(profile, options);
    p = await c.newPage();
    await p.goto('http://127.0.0.1:5173/device.html#journal');
    await p.locator('input[name=pass]').fill(pass);
    await p.getByRole('button', { name: 'Unlock journal', exact: true }).click();
    await p.getByRole('button', { name: 'Notes & reviews' }).click();
    await expect(p.getByText('restart persistence marker', { exact: true })).toBeVisible();
  } finally {
    await c.close();
    await rm(profile, { recursive: true, force: true });
  }
});
