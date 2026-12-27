import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fixture } from './helper';
test('private entry has no community imports or remote sinks; cloud schema has no journal collections', async () => {
  for (const file of readdirSync('src/local').filter((f) => /\.tsx?$/.test(f))) {
    const code = readFileSync('src/local/' + file, 'utf8');
    assert.doesNotMatch(
      code,
      /from ['"]\.\.\/(?:api|ui|pages)|navigator\.sendBeacon|new WebSocket|XMLHttpRequest|postMessage\(/,
    );
    if (file !== 'sync.ts') assert.doesNotMatch(code, /\bfetch\s*\(/);
    else assert.match(code, /http:\/\/127\.0\.0\.1:8765/);
  }
  const { db, req } = await fixture();
  const tables = db
    .prepare("SELECT lower(name) AS name FROM sqlite_master WHERE type='table'")
    .all();
  assert.ok(
    !tables.some((t) =>
      [
        'accounts',
        'orders',
        'deals',
        'positions',
        'tradegroups',
        'screenshots',
        'notes',
        'tags',
        'strategies',
        'dailyreviews',
        'sessionreviews',
        'journalsettings',
        'syncstate',
      ].includes(String(t.name)),
    ),
  );
  for (const path of ['/api/journal', '/api/screenshots', '/api/orders'])
    assert.equal((await req(path, { screenshot: 'test-private-sentinel' })).status, 404);
  assert.equal(
    (
      await req('/api/community/posts', {
        title: 'No',
        body: 'No',
        category: 'Discussion',
        deals: [],
      })
    ).status,
    400,
  );
});
test('a downgraded role, suspended member and moderated feature flags are enforced at the server', async () => {
  const { db, req } = await fixture();
  db.prepare("UPDATE users SET role='mentor' WHERE id='m'").run();
  await req('/api/admin/members/m/control', { action: 'limit-role', ceiling: 'member' }, 'a');
  assert.equal(((await (await req('/api/me')).json()) as any).role, 'member');
  await req('/api/admin/flags', { flag: 'community_posting', value: 'off' }, 'a');
  assert.equal(
    (await req('/api/community/posts', { title: 'x', body: 'x', category: 'Research' })).status,
    503,
  );
  assert.equal((await req('/api/admin/members/m/control', { action: 'suspend' }, 'a')).status, 200);
  assert.equal((await req('/api/me')).status, 401);
});
