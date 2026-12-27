import { admin } from './admin';
import { league } from './league';
import { eva } from './eva';
import { macro, ingest } from './macro';
import { community } from './community';
import { vault } from './resources';
import { dashboard } from './dashboard';
import { auth, session, mutation, logout } from './auth';
import { Fault, fail, json, rate, role, now, run, row, type Env, type Context } from './core';
export async function handle(r: Request, e: Env, fetcher: typeof fetch = fetch) {
  try {
    const u = new URL(r.url),
      p = u.pathname,
      method = r.method;
    const login = await auth(r, e, p, fetcher);
    if (login) return login;
    if (!p.startsWith('/api/') && !p.startsWith('/auth/'))
      return e.ASSETS?.fetch(r) || json({ error: 'Not found.' }, 404);
    const m = await session(e, r, fetcher);
    if (method === 'GET') await rate(e, 'read:' + m.id, 180);
    if (method !== 'GET') {
      mutation(r, e, m);
      await rate(e, 'write:' + m.id, 40);
    }
    if (method === 'POST') {
      const flag =
        p === '/api/community/posts' || p.endsWith('/comments')
          ? 'community_posting'
          : p.endsWith('/submit')
            ? 'competition_submissions'
            : '';
      if (
        flag &&
        (await row(e, 'SELECT value FROM admin_settings WHERE key=?', flag))?.value === 'off'
      )
        fail(503, 'This activity is paused by an administrator.');
    }
    if (p === '/auth/logout' && method === 'POST') return logout(r, e);
    if (p === '/api/me' && method === 'GET')
      return json({ id: m.id, name: m.name, role: m.role, csrf: m.csrf });
    if (p.startsWith('/api/admin/')) role(m, 'administrator');
    const c: Context = { r, e, m, p, u, method };
    const dash = await dashboard(c);
    if (dash) return dash;
    for (const fn of [community, vault, macro, eva, league, admin]) {
      const res = await fn(c);
      if (res) return res;
    }
    fail(404, 'This endpoint does not exist.');
  } catch (err) {
    return json(
      {
        error:
          err instanceof Fault ? err.message : 'Service temporarily unavailable. Please try again.',
      },
      err instanceof Fault ? err.status : 503,
    );
  }
}
export default {
  async fetch(r: Request, e: Env) {
    const start = Date.now();
    const res = await handle(r, e);
    const p = new URL(r.url).pathname;
    const family = p.split('/')[2] || '';
    console.info(
      JSON.stringify({
        event: 'request',
        id: crypto.randomUUID(),
        family: [
          'discord',
          'logout',
          'community',
          'resources',
          'eva',
          'macro',
          'leaderboard',
          'competitions',
          'me',
          'admin',
          'dashboard',
          'notifications',
        ].includes(family)
          ? family
          : 'other',
        method: r.method,
        status: res.status,
        ms: Date.now() - start,
      }),
    );
    return res;
  },
  async scheduled(_: unknown, e: Env) {
    await cleanup(e);
    await ingest(e);
  },
};
async function cleanup(e: Env) {
  for (const table of ['rate_windows', 'sessions', 'oauth_states'])
    await run(e, `DELETE FROM ${table} WHERE expires<?`, now());
  for (const table of ['resource_access_logs', 'notifications'])
    await run(e, `DELETE FROM ${table} WHERE created_at<datetime('now','-90 days')`);
  for (const table of ['eva_execution_logs', 'eva_briefings', 'ingestion_runs', 'market_snapshots'])
    await run(e, `DELETE FROM ${table} WHERE day<date('now','-90 days')`);
  await run(e, "DELETE FROM audit_logs WHERE created_at<datetime('now','-90 days')");
}
