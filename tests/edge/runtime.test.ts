import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { digest, random, now, day } from '../../server/core';
import { cacheKey, markets } from '../../server/eva';
test('bundled Worker on workerd with emulated D1/R2: signed content, revocation, and atomic credit ceiling', async () => {
  const origin = 'https://edge.example';
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: '.arena/worker/worker.js',
      compatibilityDate: '2026-01-15',
      d1Databases: ['DB'],
      r2Buckets: ['VAULT'],
      bindings: { APP_ORIGIN: origin, DISCORD_GUILD_ID: 'edge', RESOURCE_SIGNING_KEY: random() },
    }),
  );
  try {
    const db = await mf.getD1Database('DB');
    for (const file of readdirSync('migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      let query = '';
      for (const line of readFileSync('migrations/' + file, 'utf8').split('\n')) {
        query += line + '\n';
        if (
          line.trimEnd().endsWith(';') &&
          (!query.trimStart().startsWith('CREATE TRIGGER') || line.trim() === 'END;')
        ) {
          await db.prepare(query.trim()).run();
          query = '';
        }
      }
    }
    const tokens: Record<string, string> = {};
    for (const [id, role] of [
      ['m', 'member'],
      ['admin', 'administrator'],
    ]) {
      tokens[id] = random();
      await db.batch([
        db.prepare('INSERT INTO users(id,name,role) VALUES(?,?,?)').bind(id, id, role),
        db.prepare('INSERT INTO discord_memberships VALUES(?,?,?)').bind(id, 'edge', now()),
        db
          .prepare('INSERT INTO sessions VALUES(?,?,?,?)')
          .bind(await digest(tokens[id]), id, 'edge-csrf', now() + 600),
      ]);
    }
    const req = (path: string, body?: unknown, as = 'm') =>
      mf.dispatchFetch(origin + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          origin,
          cookie: '__Host-oph-session=' + tokens[as],
          'content-type': 'application/json',
          'x-csrf-token': 'edge-csrf',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    assert.equal((await mf.dispatchFetch(origin + '/api/me')).status, 401);
    assert.equal((await req('/api/dashboard')).status, 200);
    const bucket = await mf.getR2Bucket('VAULT');
    await bucket.put('guides/private.txt', 'Private educational fixture');
    const id = (
      (await (
        await req(
          '/api/admin/resources',
          {
            title: 'Desk reference',
            description: 'Test guide',
            kind: 'Document',
            category: 'Research',
            objectKey: 'guides/private.txt',
            mime: 'text/plain',
            roles: ['member'],
          },
          'admin',
        )
      ).json()) as any
    ).id;
    assert.ok(id);
    const issued = (await (
      await req(`/api/resources/${id}/access`, { mode: 'view' })
    ).json()) as any;
    assert.equal(await (await req(issued.url)).text(), 'Private educational fixture');
    await req(`/api/admin/resources/${id}/permissions`, { roles: [] }, 'admin');
    assert.equal((await req(issued.url)).status, 404);
    const date = new Date().toISOString();
    await db
      .prepare('INSERT INTO market_snapshots VALUES(?,?,?,?,?,?,?)')
      .bind('edge', day(), date, date, '[]', '[]', '[]')
      .run();
    for (const market of markets)
      await db
        .prepare('INSERT INTO eva_briefings VALUES(?,?,?,?,?)')
        .bind(cacheKey(day(), 'edge', market), day(), market, '{}', date)
        .run();
    for (const market of markets.slice(0, 3))
      assert.equal((await req('/api/eva/daily-forecast', { market })).status, 200);
    const rest = await Promise.all(
      markets.slice(3).map((market) => req('/api/eva/daily-forecast', { market })),
    );
    assert.ok(rest.every((r) => r.status === 429));
    assert.equal(((await (await req('/api/eva/quota')).json()) as any).remaining, 0);
  } finally {
    await mf.dispose();
  }
});
