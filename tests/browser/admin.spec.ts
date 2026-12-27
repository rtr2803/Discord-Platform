import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { database } from '../../dev/database';
import { seedWorkspace } from '../../dev/seed';
import { random, digest, now } from '../../server/core';
// Provision an isolated server-side test identity, not a role toggle in the client or Worker.
test('authorized administrator approves a request, publishes sourced research and sees the audit trail', async ({
  page,
}) => {
  const selector = random(),
    hash = await digest(selector),
    uid = 'guest-' + hash.slice(0, 16);
  mkdirSync('.arena/demo-sessions', { recursive: true });
  const { db } = database('.arena/demo-sessions/' + hash + '.sqlite');
  try {
    seedWorkspace(db);
    db.prepare("INSERT INTO users(id,name,role) VALUES(?,'Test curator','administrator')").run(uid);
    db.prepare('INSERT INTO discord_memberships VALUES(?,?,?)').run(
      uid,
      'illustrative-workspace',
      now(),
    );
    db.prepare('INSERT INTO resource_download_requests(id,resource_id,user_id) VALUES(?,?,?)').run(
      crypto.randomUUID(),
      'inflation',
      'member-i',
    );
  } finally {
    db.close();
  }
  await page.addInitScript((key) => sessionStorage.setItem('oph.demo', key), selector);
  await page.goto('/#/admin');
  await expect(page.getByRole('heading', { name: 'Administration', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resources', exact: true }).click();
  await page.getByRole('button', { name: 'Approve 30 min' }).click();
  await expect(page.getByText('No pending requests.')).toBeVisible();
  await page.getByRole('button', { name: 'Macro sources', exact: true }).click();
  const form = page.locator('form').filter({ has: page.getByLabel('Event title') });
  await form.getByLabel('Event title').fill('Illustrative official-release review');
  await form.getByLabel('Country', { exact: true }).fill('United States');
  await form.getByLabel('Currency (ISO)').fill('USD');
  await form.getByLabel('Unit', { exact: true }).fill('%');
  await form.getByLabel('Official release link').fill('https://www.bls.gov/cpi/');
  await form.getByLabel('Release time (UTC)').fill('2026-12-28T13:30');
  await form.getByRole('button', { name: 'Publish event' }).click();
  await page.getByRole('button', { name: 'Audit trail', exact: true }).click();
  await expect(page.getByText('event.publish', { exact: true })).toBeVisible();
  await expect(page.getByText('download.approved', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Macro Desk' }).click();
  await expect(
    page.getByText('Illustrative official-release review', { exact: true }),
  ).toBeVisible();
});
