import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deploymentConfig } from '../scripts/config.mjs';
test('deployment generator leaves optional services unbound, parses JSONC, and excludes secrets', () => {
  const env = {
    D1_DATABASE_ID: crypto.randomUUID(),
    APP_ORIGIN: 'https://workspace.example',
    DISCORD_CLIENT_SECRET: 'fixture-not-for-bundle',
    DISCORD_BOT_TOKEN: 'fixture-not-for-bundle',
  };
  const template = readFileSync('wrangler.jsonc', 'utf8');
  const cfg = deploymentConfig(env, template);
  assert.equal(cfg.ai, undefined);
  assert.equal(cfg.r2_buckets, undefined);
  assert.ok(!JSON.stringify(cfg).includes('fixture-not-for-bundle'));
  assert.throws(() => deploymentConfig({ ...env, APPROVED_FREE_MODEL: 'unapproved' }, template));
  assert.throws(() =>
    deploymentConfig({ ...env, APP_ORIGIN: 'http://insecure.example' }, template),
  );
});
