import {
  body,
  choice,
  text,
  rows,
  row,
  stmt,
  run,
  json,
  fail,
  now,
  hex,
  rate,
  audit,
  type Context,
  type Env,
  type Member,
} from './core';
export const entitled =
  "( ?='administrator' OR EXISTS(SELECT 1 FROM resource_permissions rp WHERE rp.resource_id=r.id AND rp.role=?))";
const allowedMimes = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'video/mp4',
  'text/plain',
] as const;
const log = (e: Env, m: Member, id: string, a: string) =>
  run(e, 'INSERT INTO resource_access_logs(user_id,resource_id,action) VALUES(?,?,?)', m.id, id, a);
async function signature(e: Env, value: string, verify?: string) {
  if (!e.RESOURCE_SIGNING_KEY || e.RESOURCE_SIGNING_KEY.length < 32)
    fail(503, 'Resource signing has not been configured.');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(e.RESOURCE_SIGNING_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  if (verify !== undefined) {
    if (!/^[a-f0-9]{64}$/.test(verify)) return false;
    const bytes = Uint8Array.from(verify.match(/../g)!, (v) => parseInt(v, 16));
    return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(value));
  }
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)));
}
const ownerCheck = (e: Env, id: string, m: Member) =>
  row(e, 'SELECT r.* FROM resource_metadata r WHERE r.id=? AND ' + entitled, id, m.role, m.role);
export async function vault({ r, e, m, p, u, method }: Context) {
  if (p === '/api/resources' && method === 'GET')
    return json(
      await rows(
        e,
        `SELECT r.id,r.title,r.description,r.category,r.kind,r.created_at,(SELECT status FROM resource_download_requests WHERE resource_id=r.id AND user_id=?) AS request_status FROM resource_metadata r WHERE ${entitled} ORDER BY r.created_at DESC LIMIT 100`,
        m.id,
        m.role,
        m.role,
      ),
    );
  if (p === '/api/resource-categories' && method === 'GET')
    return json(await rows(e, 'SELECT name FROM resource_categories ORDER BY name'));
  if (p === '/api/admin/resource-categories' && method === 'POST') {
    const b = await body(r, ['name']),
      name = text(b.name, 50);
    await e.DB.batch([
      stmt(e, 'INSERT OR IGNORE INTO resource_categories VALUES(?)', name),
      audit(e, m, 'category.create', name),
    ]);
    return json({ ok: true });
  }
  if (p === '/api/admin/resources' && method === 'POST') {
    const b = await body(r, [
        'title',
        'description',
        'kind',
        'category',
        'body',
        'objectKey',
        'mime',
        'roles',
      ]),
      id = crypto.randomUUID(),
      kind = choice(b.kind, [
        'Document',
        'PDF',
        'Video',
        'Image',
        'Template',
        'Course',
        'Playbook',
      ]);
    if (!(await row(e, 'SELECT name FROM resource_categories WHERE name=?', text(b.category, 50))))
      fail(400, 'Unknown resource category.');
    if (!Array.isArray(b.roles) || b.roles.length > 4) fail(400, 'Choose resource permissions.');
    const roles = [
      ...new Set<string>(
        b.roles.map((v: any) => choice(v, ['member', 'moderator', 'mentor', 'administrator'])),
      ),
    ];
    const key = b.objectKey ? text(b.objectKey, 220) : null;
    if (key && (!e.VAULT || !/^[-\w./]+$/.test(key) || key.includes('..')))
      fail(400, 'Private storage is unavailable or the object key is invalid.');
    await e.DB.batch([
      stmt(
        e,
        'INSERT INTO resource_metadata(id,title,description,category,kind,body,object_key,mime) VALUES(?,?,?,?,?,?,?,?)',
        id,
        text(b.title, 140),
        text(b.description, 500),
        b.category,
        kind,
        key ? '' : text(b.body, 5500),
        key,
        key ? choice(b.mime, allowedMimes) : 'text/plain',
      ),
      ...roles.map((v) => stmt(e, 'INSERT INTO resource_permissions VALUES(?,?)', id, v)),
      audit(e, m, 'resource.create', id),
    ]);
    return json({ id }, 201);
  }
  const approve = p.match(/^\/api\/admin\/resources\/([\w-]+)\/approve-download$/);
  if (method === 'POST' && approve) {
    const b = await body(r, ['requestId', 'decision']),
      decision = choice(b.decision, ['approved', 'rejected']),
      id = text(b.requestId, 100);
    const pending = await row(
      e,
      "SELECT user_id FROM resource_download_requests WHERE id=? AND status='pending' AND resource_id=?",
      id,
      approve[1],
    );
    if (!pending) fail(404, 'Pending request not found.');
    await e.DB.batch([
      stmt(
        e,
        "UPDATE resource_download_requests SET status=?,expires=? WHERE id=? AND status='pending'",
        decision,
        now() + 1800,
        id,
      ),
      stmt(
        e,
        'INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)',
        pending.user_id,
        'Download request ' + decision,
        'Check the resource in your vault.',
      ),
      audit(e, m, 'download.' + decision, id),
    ]);
    return json({ ok: true });
  }
  const a = p.match(/^\/api\/resources\/([\w-]+)(?:\/(download-request|access|content))?$/);
  if (!a) return;
  const [, id, action] = a;
  const item = await ownerCheck(e, id, m);
  if (!item) {
    await log(e, m, id, 'denied');
    fail(404, 'Resource not found.');
  }
  if (method === 'GET' && !action) {
    await log(e, m, id, 'metadata');
    return json({
      id,
      title: item.title,
      description: item.description,
      kind: item.kind,
      category: item.category,
      request: await row(
        e,
        'SELECT status,expires FROM resource_download_requests WHERE resource_id=? AND user_id=?',
        id,
        m.id,
      ),
    });
  }
  if (method === 'POST' && action === 'download-request') {
    await body(r, []);
    await run(
      e,
      "INSERT INTO resource_download_requests(id,resource_id,user_id) VALUES(?,?,?) ON CONFLICT(resource_id,user_id) DO UPDATE SET status='pending',expires=0 WHERE status='rejected' OR (status='approved' AND expires<=?)",
      crypto.randomUUID(),
      id,
      m.id,
      now(),
    );
    return json({ ok: true });
  }
  if ((method === 'POST' && action === 'access') || (method === 'GET' && action === 'content')) {
    const mode = choice(
      action === 'access' ? (await body(r, ['mode'])).mode : u.searchParams.get('mode'),
      ['view', 'download'],
    );
    if (
      mode === 'download' &&
      !(await row(
        e,
        "SELECT id FROM resource_download_requests WHERE user_id=? AND resource_id=? AND status='approved' AND expires>?",
        m.id,
        id,
        now(),
      ))
    ) {
      await log(e, m, id, 'download.denied');
      fail(403, 'A current download approval is required.');
    }
    const exp = action === 'access' ? now() + 90 : Number(u.searchParams.get('exp'));
    if (!Number.isSafeInteger(exp) || exp <= now() || exp > now() + 90) {
      await log(e, m, id, 'expired');
      fail(403, 'Access link expired.');
    }
    const sig = await signature(
      e,
      JSON.stringify([id, m.id, m.csrf, mode, exp]),
      action === 'content' ? u.searchParams.get('sig') || '' : undefined,
    );
    if (action === 'access') {
      await log(e, m, id, 'issue.' + mode);
      return json({
        url: `/api/resources/${id}/content?mode=${mode}&exp=${exp}&sig=${sig}`,
        expires: exp,
        mime: item.mime,
      });
    }
    if (sig !== true) {
      await log(e, m, id, 'signature.denied');
      fail(403, 'Invalid access authorization.');
    }
    await log(e, m, id, mode);
    let content: BodyInit = item.body;
    if (item.object_key) {
      if (!e.VAULT) fail(503, 'Private object storage is unavailable.');
      await rate(e, 'r2:read', 150000, 86400);
      const obj = await e.VAULT.get(item.object_key);
      if (!obj) fail(404, 'Private object not found.');
      content = obj.body;
    }
    return new Response(content, {
      headers: {
        'content-type': item.mime,
        'content-disposition':
          mode === 'download'
            ? `attachment; filename="ophanim-${id}.${item.mime === 'application/pdf' ? 'pdf' : item.mime === 'text/plain' ? 'txt' : item.mime.split('/')[1]}"`
            : 'inline',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'referrer-policy': 'no-referrer',
      },
    });
  }
}
