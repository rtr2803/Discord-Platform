import { test, expect } from '@playwright/test';
test('manual history import, private strategy and prop challenge persist through the device UI', async ({
  page,
}) => {
  await page.goto('/device.html#journal');
  const pass = 'private tools test passphrase';
  await page.locator('[name=pass]').fill(pass);
  await page.getByLabel('Confirm passphrase').fill(pass);
  await page.getByRole('button', { name: 'Create encrypted journal' }).click();
  await page.getByRole('button', { name: 'Import & sync' }).click();
  await page.getByRole('button', { name: 'Manual report' }).click();
  await page.getByLabel('Broker server').fill('FixtureBroker');
  await page.getByLabel('Account login').fill('fixture-account');
  await page.getByLabel('Account currency').fill('EUR');
  await page.getByLabel('Broker UTC offset (minutes)').fill('0');
  await page.getByLabel('Local report file').setInputFiles({
    name: 'illustrative.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'ticket,time_msc,position_id,type,entry,volume,symbol,profit,commission,swap,fee\n1,1700000000001,7,buy,in,1,TEST,0,-1,0,0\n2,1700000000101,7,sell,out,1,TEST,20,-1,0,0',
    ),
  });
  await page.getByRole('button', { name: 'Process report' }).click();
  await expect(page.getByText('Imported 2 deals and 0 orders on this device.')).toBeVisible();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.metric').filter({ hasText: 'Trade net' })).toContainText('18.00');
  await expect(page.getByRole('heading', { name: 'Performance calendar' })).toBeVisible();
  await page.goto('/device.html#playbook');
  await page.getByRole('button', { name: 'New private strategy' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Private strategy fixture');
  await page.getByLabel('Setup description').fill('Document an observed setup.');
  await page.getByRole('button', { name: 'Save on device' }).click();
  await expect(page.getByRole('heading', { name: 'Private strategy fixture' })).toBeVisible();
  await page.goto('/device.html#prop');
  await page.getByRole('button', { name: 'Add challenge' }).click();
  for (const [k, v] of Object.entries({
    name: 'Manual challenge',
    currency: 'EUR',
    size: 10000,
    initial: 10000,
    balance: 10100,
    day_start: 10000,
    target: 1000,
    daily: 5,
    overall: 10,
    minimum: 5,
    days: 2,
    best_day: 65,
    consistency: 30,
  }))
    await page.locator(`input[name="${k}"]`).fill(String(v));
  await page.getByRole('button', { name: 'Save challenge' }).click();
  await expect(page.getByRole('heading', { name: 'Manual challenge' })).toBeVisible();
  await expect(page.getByText(/Above entered limit/)).toBeVisible();
});
