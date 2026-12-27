import {
  cookie,
  digest,
  fail,
  json,
  now,
  random,
  rate,
  row,
  run,
  sameOrigin,
  stmt,
  type Env,
  type Member,
  type Role,
} from './core';
const COOKIE = '__Host-oph-session',
  STATE = '__Host-oph-state';
const setCookie = (key: string, v: string, age: number) =>
  `${key}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export function mappedRole(e: Env, ids: string[]): Role {
  return e.DISCORD_ADMIN_ROLE_ID && ids.includes(e.DISCORD_ADMIN_ROLE_ID)
    ? 'administrator'
    : e.DISCORD_MOD_ROLE_ID && ids.includes(e.DISCORD_MOD_ROLE_ID)
      ? 'moderator'
      : e.DISCORD_MENTOR_ROLE_ID && ids.includes(e.DISCORD_MENTOR_ROLE_ID)
        ? 'mentor'
        : 'member';
}
async function membership(e: Env, id: string, fetcher: typeof fetch) {
  if (!e.DISCORD_BOT_TOKEN || !e.DISCORD_GUILD_ID)
    fail(503, 'Discord membership verification is not configured.');
  const res = await fetcher(
    `https://discord.com/api/v10/guilds/${e.DISCORD_GUILD_ID}/members/${id}`,
    { headers: { authorization: `Bot ${e.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(7000) },
  );
  if (res.status === 404) {
    await run(e, 'DELETE FROM sessions WHERE user_id=?', id);
    fail(403, 'Membership in the OPHANIM Discord server is required.');
  }
  if (!res.ok) fail(503, 'Discord membership verification is temporarily unavailable.');
  const v: any = await res.json();
  if (v.user?.id !== id || !Array.isArray(v.roles) || v.pending === true)
    fail(403, 'Verified Discord membership is required.');
  return mappedRole(e, v.roles);
}
export async function session(e: Env, r: Request, fetcher: typeof fetch = fetch): Promise<Member> {
  const token = cookie(r, COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token)) fail(401, 'Sign in with Discord to open your workspace.');
  const m = await row<Member>(
    e,
    'SELECT u.id,u.name,u.role,s.csrf,d.verified_at FROM sessions s JOIN users u ON s.user_id=u.id JOIN discord_memberships d ON d.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND d.guild=?',
    await digest(token),
    now(),
    e.DISCORD_GUILD_ID || '',
  );
  if (!m) fail(401, 'Session expired. Sign in again.');
  if (m.verified_at < now() - 300) {
    m.role = await membership(e, m.id, fetcher);
    await e.DB.batch([
      stmt(e, 'UPDATE users SET role=? WHERE id=?', m.role, m.id),
      stmt(e, 'UPDATE discord_memberships SET verified_at=? WHERE user_id=?', now(), m.id),
    ]);
  }
  const control = await row(
    e,
    'SELECT suspended,role_ceiling FROM member_controls WHERE user_id=?',
    m.id,
  );
  if (control?.suspended) fail(403, 'Member access is suspended.');
  const hierarchy: Role[] = ['member', 'mentor', 'moderator', 'administrator'];
  if (control)
    m.role =
      hierarchy[Math.min(hierarchy.indexOf(m.role), hierarchy.indexOf(control.role_ceiling))] ||
      'member';
  return m;
}
export async function auth(r: Request, e: Env, p: string, fetcher: typeof fetch = fetch) {
  if (!['/auth/discord', '/auth/discord/callback'].includes(p)) return;
  if (r.method !== 'GET') fail(405, 'Method not allowed.');
  if (
    !e.APP_ORIGIN ||
    !e.DISCORD_CLIENT_SECRET ||
    !e.DISCORD_CLIENT_ID ||
    !e.DISCORD_BOT_TOKEN ||
    !e.DISCORD_GUILD_ID
  )
    fail(503, 'Discord sign-in has not been configured by the workspace owner.');
  await rate(e, 'oauth:' + (await digest(r.headers.get('cf-connecting-ip') || 'local')), 20, 300);
  const redirect = e.APP_ORIGIN + '/auth/discord/callback';
  if (p === '/auth/discord') {
    const state = random();
    await run(e, 'INSERT INTO oauth_states VALUES(?,?)', await digest(state), now() + 300);
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: e.DISCORD_CLIENT_ID,
      redirect_uri: redirect,
      scope: 'identify',
      state,
    }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        location: url.href,
        'set-cookie': setCookie(STATE, state, 300),
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      },
    });
  }
  const q = new URL(r.url).searchParams,
    state = q.get('state'),
    code = q.get('code');
  if (
    !state ||
    !code ||
    state !== cookie(r, STATE) ||
    !(await row(
      e,
      'DELETE FROM oauth_states WHERE hash=? AND expires>? RETURNING hash',
      await digest(state),
      now(),
    ))
  )
    fail(403, 'Invalid or expired sign-in request.');
  const t = await fetcher('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: e.DISCORD_CLIENT_ID,
      client_secret: e.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!t.ok) fail(401, 'Discord did not authorize this sign-in.');
  const token: any = await t.json();
  const who = await fetcher('https://discord.com/api/v10/users/@me', {
    headers: { authorization: 'Bearer ' + token.access_token },
    signal: AbortSignal.timeout(8000),
  });
  if (!who.ok) fail(401, 'Could not verify your Discord identity.');
  const u: any = await who.json();
  if (!/^\d{1,22}$/.test(u.id) || !u.username) fail(401, 'Invalid Discord identity.');
  if (await row(e, 'SELECT user_id FROM member_controls WHERE user_id=? AND suspended=1', u.id))
    fail(403, 'Member access is suspended.');
  const role = await membership(e, u.id, fetcher),
    raw = random();
  await e.DB.batch([
    stmt(
      e,
      'INSERT INTO users(id,name,avatar,role) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,avatar=excluded.avatar,role=excluded.role',
      u.id,
      u.global_name || u.username,
      u.avatar || null,
      role,
    ),
    stmt(
      e,
      'INSERT INTO discord_memberships VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET guild=excluded.guild,verified_at=excluded.verified_at',
      u.id,
      e.DISCORD_GUILD_ID,
      now(),
    ),
    stmt(
      e,
      'INSERT INTO sessions VALUES(?,?,?,?)',
      await digest(raw),
      u.id,
      random(),
      now() + 8 * 3600,
    ),
  ]);
  const headers = new Headers({
    location: e.APP_ORIGIN + '/',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
  });
  headers.append('set-cookie', setCookie(COOKIE, raw, 8 * 3600));
  headers.append('set-cookie', setCookie(STATE, '', 0));
  return new Response(null, { status: 302, headers });
}
export function mutation(r: Request, e: Env, m: Member) {
  sameOrigin(r, e);
  if (r.headers.get('x-csrf-token') !== m.csrf)
    fail(403, 'Request verification expired. Reload your workspace.');
}
export async function logout(r: Request, e: Env) {
  await run(e, 'DELETE FROM sessions WHERE token_hash=?', await digest(cookie(r, COOKIE)));
  const res = json({ ok: true });
  res.headers.set('set-cookie', setCookie(COOKIE, '', 0));
  return res;
}
