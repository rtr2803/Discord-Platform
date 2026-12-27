import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

/** Only allowlisted public deployment variables are written; secrets stay in Wrangler's secret store. */
export function deploymentConfig(env, template) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(env.D1_DATABASE_ID || ''))
    throw Error('Provide the D1_DATABASE_ID returned by your Cloudflare account.');
  const origin = new URL(env.APP_ORIGIN);
  if (origin.protocol !== 'https:' || origin.origin !== env.APP_ORIGIN)
    throw Error('APP_ORIGIN must be an exact HTTPS origin.');
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', template);
  if (parsed.error) throw Error('Invalid Wrangler configuration template.');
  const config = parsed.config;
  config.d1_databases[0].database_id = env.D1_DATABASE_ID;
  const allowed = [
    'APP_ORIGIN',
    'DISCORD_CLIENT_ID',
    'DISCORD_GUILD_ID',
    'DISCORD_ADMIN_ROLE_ID',
    'DISCORD_MOD_ROLE_ID',
    'DISCORD_MENTOR_ROLE_ID',
    'APPROVED_FREE_MODEL',
    'CLOUDFLARE_FREE_PLAN_CONFIRMED',
  ];
  config.vars = Object.fromEntries(allowed.filter((k) => env[k]).map((k) => [k, env[k]]));
  if (env.R2_BUCKET_NAME)
    config.r2_buckets = [{ binding: 'VAULT', bucket_name: env.R2_BUCKET_NAME }];
  if (env.APPROVED_FREE_MODEL) {
    if (
      env.APPROVED_FREE_MODEL !== '@cf/meta/llama-3.2-3b-instruct' ||
      env.CLOUDFLARE_FREE_PLAN_CONFIRMED !== 'true'
    )
      throw Error(
        'Explicit Free-plan confirmation and the exact free-mode allowlist entry are required.',
      );
    config.ai = { binding: 'AI' };
  }
  return config;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = deploymentConfig(process.env, fs.readFileSync('wrangler.jsonc', 'utf8'));
  fs.writeFileSync('wrangler.deploy.json', JSON.stringify(config, null, 2));
  console.log('Deployment config created. No secrets written.');
}
