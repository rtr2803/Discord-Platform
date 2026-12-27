import { body, choice, rows, row, stmt, audit, json, fail, type Context } from './core';
export async function admin({ p, m, e, method, r }: Context) {
  if (!p.startsWith('/api/admin/')) return;
  if (method === 'GET' && p === '/api/admin/access')
    return json(
      await rows(
        e,
        'SELECT id,user_id,resource_id,action,created_at FROM resource_access_logs ORDER BY id DESC LIMIT 100',
      ),
    );
  if (method === 'GET' && p === '/api/admin/flags')
    return json(await rows(e, 'SELECT key,value FROM admin_settings'));
  if (method === 'POST' && p === '/api/admin/flags') {
    const b = await body(r, ['flag', 'value']),
      k = choice(b.flag, ['community_posting', 'competition_submissions']),
      v = choice(b.value, ['on', 'off']);
    await e.DB.batch([
      stmt(e, 'UPDATE admin_settings SET value=? WHERE key=?', v, k),
      audit(e, m, 'flag.' + v, k),
    ]);
    return json({ ok: true });
  }
  const user = p.match(/^\/api\/admin\/members\/([\w-]+)\/control$/);
  if (user && method === 'POST') {
    const b = await body(r, ['action', 'ceiling']),
      id = user[1],
      target = await row(e, 'SELECT role FROM users WHERE id=?', id);
    if (!target) fail(404, 'Member not found.');
    if (id === m.id || target.role === 'administrator')
      fail(403, 'Administrator accounts are managed through Discord.');
    const action = choice(b.action, ['suspend', 'restore', 'revoke', 'limit-role']);
    let op = stmt(e, 'DELETE FROM sessions WHERE user_id=?', id);
    if (action === 'suspend' || action === 'restore')
      op = stmt(
        e,
        'INSERT INTO member_controls(user_id,suspended) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET suspended=excluded.suspended',
        id,
        action === 'suspend' ? 1 : 0,
      );
    if (action === 'limit-role')
      op = stmt(
        e,
        'INSERT INTO member_controls(user_id,role_ceiling) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET role_ceiling=excluded.role_ceiling',
        id,
        choice(b.ceiling, ['member', 'mentor', 'moderator', 'administrator']),
      );
    await e.DB.batch([
      op,
      audit(e, m, 'member.' + action, id),
      ...(action === 'suspend' ? [stmt(e, 'DELETE FROM sessions WHERE user_id=?', id)] : []),
    ]);
    return json({ ok: true });
  }
  const resource = p.match(/^\/api\/admin\/resources\/([\w-]+)\/permissions$/);
  if (resource && method === 'POST') {
    const b = await body(r, ['roles']);
    if (!Array.isArray(b.roles) || b.roles.length > 4) fail(400, 'Invalid entitlement list.');
    if (!(await row(e, 'SELECT id FROM resource_metadata WHERE id=?', resource[1])))
      fail(404, 'Resource not found.');
    const roles = [
      ...new Set<string>(
        b.roles.map((v) => choice(v, ['member', 'mentor', 'moderator', 'administrator'])),
      ),
    ];
    await e.DB.batch([
      stmt(e, 'DELETE FROM resource_permissions WHERE resource_id=?', resource[1]),
      ...roles.map((v) => stmt(e, 'INSERT INTO resource_permissions VALUES(?,?)', resource[1], v)),
      audit(e, m, 'resource.permissions', resource[1]),
    ]);
    return json({ ok: true });
  }
}
