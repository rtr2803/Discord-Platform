import { test, expect } from '@playwright/test';
test('dashboard customization, instrument selection, command navigation and language persist', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();
  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await page.getByRole('checkbox', { name: 'EVA briefing' }).uncheck();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('Your daily market briefing')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Your daily market briefing')).toHaveCount(0);
  await page.getByLabel('Chart instrument').selectOption('XAU/USD');
  await expect(page.locator('.quote-line')).toContainText('2,348.60');
  await page.getByRole('button', { name: '1W', exact: true }).click();
  await page.getByRole('button', { name: 'Edit watchlist' }).click();
  await page.getByRole('checkbox', { name: /US Dollar Index/ }).check();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.watch-table')).toContainText('DXY');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Find a tool or workspace…').fill('settings');
  await page.getByRole('dialog').getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Interface language').selectOption('fr');
  await expect(page.getByRole('heading', { name: 'Paramètres' })).toBeVisible();
});
test('community post/reply, protected resource request and cached forecast', async ({ page }) => {
  await page.goto('/#/community');
  await page.getByRole('button', { name: 'New post' }).click();
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Browser test discussion');
  await page.getByRole('textbox', { name: 'Post', exact: true }).fill('Community workflow check.');
  await page.getByRole('button', { name: 'Publish post' }).click();
  await page.getByRole('heading', { name: 'Browser test discussion' }).first().click();
  await page.getByLabel('Your reply').fill('Verified reply');
  await page.getByRole('button', { name: 'Post reply' }).click();
  await expect(page.getByRole('dialog')).toContainText('Verified reply');
  await page.getByLabel('Close', { exact: true }).click();
  await page.getByRole('link', { name: 'Resource Vault' }).click();
  await page.getByRole('button', { name: 'Open resource' }).first().click();
  await expect(page.locator('.reader .readable')).toBeVisible();
  await page.getByRole('button', { name: 'Request a download' }).click();
  await expect(
    page.getByRole('button', { name: 'Awaiting administrator approval' }),
  ).toBeDisabled();
  await page.getByLabel('Close', { exact: true }).click();
  await page.getByRole('link', { name: /EVA Intelligence/ }).click();
  await page.getByRole('button', { name: 'Open daily forecast' }).click();
  await expect(page.getByRole('heading', { name: 'Daily research briefing' })).toBeVisible();
  await expect(page.getByText(/2 \/ 3 daily credits/)).toBeVisible();
});
test('mobile navigation, source event details and responsive layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Market overview' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByLabel('Open navigation').click();
  await page.getByRole('link', { name: 'Macro Desk' }).click();
  await page.getByRole('button', { name: 'Open US Consumer Price Index' }).click();
  await expect(page.getByRole('dialog')).toContainText('Recorded:');
  await expect(page.getByRole('dialog').getByRole('link').first()).toHaveAttribute(
    'href',
    /^https:/,
  );
});

test('French market-group labels preserve the backend enum and return a briefing', async ({
  page,
}) => {
  await page.goto('/#/settings');
  await page.getByLabel('Interface language').selectOption('fr');
  await page.getByRole('link', { name: /Intelligence EVA/ }).click();
  await page.getByLabel('Groupe de marchés').selectOption('Commodities');
  await page.getByRole('button', { name: 'Ouvrir la prévision du jour' }).click();
  await expect(
    page.getByRole('heading', { name: 'Synthèse de recherche quotidienne' }),
  ).toBeVisible();
});
