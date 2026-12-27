import { test } from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../dev/database';
import { handle } from '../server/worker';
const base = 'https://workspace.test';
function setup() {
  const { DB } = database();
  const e = {
    DB,
    APP_ORIGIN: base,
    DISCORD_GUILD_ID: 'guild',
    DISCORD_CLIENT_ID: 'client',
    DISCORD_CLIENT_SECRET: 'test-only',
    DISCORD_BOT_TOKEN: 'test-only',
    DISCORD_ADMIN_ROLE_ID: 'admin',
  };
  return { e, req: (p: string, init?: RequestInit) => new Request(base + p, init) };
}
async function login(status = 200) {
  const { e, req } = setup();
  const fetcher = async (input: any) =>
    String(input).includes('/token')
      ? Response.json({ access_token: 'fixture' })
      : String(input).includes('/members/')
        ? Response.json({ user: { id: '12' }, roles: [] }, { status })
        : Response.json({ id: '12', username: 'member' });
  const begin = await handle(req('/auth/discord'), e, fetcher),
    loc = new URL(begin.headers.get('location')!);
  assert.equal(loc.searchParams.get('scope'), 'identify');
  const cb = req('/auth/discord/callback?code=valid&state=' + loc.searchParams.get('state'), {
    headers: { cookie: begin.headers.get('set-cookie')!.split(';')[0] },
  });
  const finish = await handle(cb, e, fetcher);
  return { e, req, finish, cb, fetcher };
}
test('non-member denied; no session issued', async () => {
  const { finish } = await login(404);
  assert.equal(finish.status, 403);
  assert.equal(finish.headers.has('set-cookie'), false);
});
test('member session, replay, RBAC and CSRF enforced by handler', async () => {
  const { finish, cb, e, req, fetcher } = await login();
  assert.equal(finish.status, 302);
  assert.equal((await handle(cb, e, fetcher)).status, 403);
  const cookie = finish.headers.getSetCookie()[0].split(';')[0];
  assert.match(finish.headers.getSetCookie()[0], /HttpOnly; Secure/);
  const me = (await (await handle(req('/api/me', { headers: { cookie } }), e)).json()) as any;
  assert.equal(me.role, 'member');
  assert.equal((await handle(req('/api/admin/audit', { headers: { cookie } }), e)).status, 403);
  assert.equal(
    (await handle(req('/auth/logout', { method: 'POST', headers: { cookie, origin: base } }), e))
      .status,
    403,
  );
  assert.equal(
    (
      await handle(
        req('/auth/logout', {
          method: 'POST',
          headers: { cookie, origin: base, 'x-csrf-token': me.csrf },
        }),
        e,
      )
    ).status,
    200,
  );
  assert.equal((await handle(req('/api/me', { headers: { cookie } }), e)).status, 401);
});
test('unconfigured production is private; fake demo headers ignored', async () => {
  const { e, req } = setup();
  assert.equal(
    (await handle(req('/api/me', { headers: { 'x-demo-session': 'abc' } }), e)).status,
    401,
  );
  assert.equal((await handle(req('/auth/discord'), { DB: e.DB })).status, 503);
  assert.equal((await handle(req('/auth/discord/callback?state=fake&code=x'), e)).status, 403);
});
test('stale membership is rechecked; upstream outage fails closed, guild departure revokes sessions', async () => {
  const { e, req, finish } = await login();
  const cookie = finish.headers.getSetCookie()[0].split(';')[0];
  await e.DB.prepare('UPDATE discord_memberships SET verified_at=0').run();
  const request = () => req('/api/me', { headers: { cookie } });
  assert.equal(
    (await handle(request(), e, async () => new Response('', { status: 429 }))).status,
    503,
  );
  assert.equal(
    (await handle(request(), e, async () => new Response('', { status: 404 }))).status,
    403,
  );
  assert.equal((await handle(request(), e)).status, 401);
});
