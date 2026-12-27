import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helper';
import { day } from '../server/core';
import { MODEL } from '../server/eva';
async function start() {
  const s = await fixture(),
    date = new Date().toISOString();
  s.db
    .prepare('INSERT INTO market_snapshots VALUES(?,?,?,?,?,?,?)')
    .run('test-snapshot', day(), date, date, '[]', '["Test observation"]', '[]');
  let calls = 0;
  s.e.APPROVED_FREE_MODEL = MODEL;
  s.e.CLOUDFLARE_FREE_PLAN_CONFIRMED = 'true';
  s.e.AI = {
    run: async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 3));
      return {
        response: JSON.stringify(
          Object.fromEntries(
            [
              'drivers',
              'cross_asset',
              'bullish',
              'bearish',
              'neutral',
              'catalysts',
              'risks',
              'invalidations',
              'confidence',
            ].map((k) => [k, 'Fixture scenario']),
          ),
        ),
      };
    },
  };
  s.db.exec('UPDATE eva_config SET enabled=1');
  return {
    ...s,
    calls: () => calls,
    ask: (market: string, as = 'm') => s.req('/api/eva/daily-forecast', { market }, as),
  };
}
test('concurrent duplicate requests, shared cached briefing and three-credit ceiling', async () => {
  const s = await start();
  const dup = await Promise.all(Array.from({ length: 5 }, () => s.ask('Multi-asset')));
  assert.ok(dup.some((r) => r.ok));
  assert.equal(s.calls(), 1);
  assert.equal((await s.ask('Multi-asset', 'b')).status, 200);
  assert.equal(s.calls(), 1);
  await s.ask('Foreign exchange');
  await s.ask('Equity indices');
  assert.equal((await s.ask('Commodities')).status, 429);
  s.db.exec('UPDATE eva_config SET enabled=0');
  assert.equal((await s.ask('Multi-asset')).status, 200);
  assert.equal(s.calls(), 3);
});
test('failed call refunds user, not global ceiling; no fallback; private fields rejected', async () => {
  const s = await start();
  s.e.AI = {
    run: async () => {
      throw Error('Unavailable');
    },
  };
  s.db.exec('UPDATE eva_config SET daily_limit=1');
  assert.equal((await s.ask('Multi-asset')).status, 503);
  assert.equal((await s.ask('Commodities')).status, 429);
  const q = (await (await s.req('/api/eva/quota')).json()) as any;
  assert.equal(q.remaining, 3);
  assert.equal(
    (await s.req('/api/eva/daily-forecast', { market: 'Multi-asset', journal: 'private' })).status,
    400,
  );
  assert.equal((await s.req('/api/eva/daily-forecast', { market: 'x'.repeat(250) })).status, 413);
});
test('no unapproved model, paid budget or oversized prompt can trigger provider execution', async () => {
  const s = await start();
  s.e.APPROVED_FREE_MODEL = 'not-approved';
  assert.equal((await s.ask('Multi-asset')).status, 503);
  s.e.APPROVED_FREE_MODEL = MODEL;
  assert.equal(
    (
      await s.req(
        '/api/admin/eva/config',
        {
          enabled: true,
          model: MODEL,
          daily_limit: 10,
          user_limit: 3,
          input_limit: 3000,
          output_limit: 650,
          monthly_budget: 1,
          paid_enabled: true,
        },
        'a',
      )
    ).status,
    400,
  );
  s.db.prepare('UPDATE market_snapshots SET facts=?').run(JSON.stringify(['x'.repeat(4000)]));
  assert.equal((await s.ask('Multi-asset')).status, 503);
  assert.equal(s.calls(), 0);
  assert.equal(((await (await s.req('/api/eva/quota')).json()) as any).remaining, 3);
});
