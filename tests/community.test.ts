import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helper';
test('community persistence, comments, notification and moderation', async () => {
  const { req } = await fixture();
  const b = (await (
    await req('/api/community/posts', {
      title: 'Policy notes',
      body: 'Discuss the release',
      category: 'Research',
    })
  ).json()) as any;
  assert.ok(b.id);
  assert.equal(
    (await req(`/api/community/posts/${b.id}/comments`, { body: 'Useful context' }, 'b')).status,
    201,
  );
  assert.equal(((await (await req('/api/notifications')).json()) as any[]).length, 1);
  assert.equal(
    (await req(`/api/community/posts/${b.id}/moderate`, { action: 'hide' })).status,
    403,
  );
  await req(`/api/community/posts/${b.id}/moderate`, { action: 'hide' }, 'a');
  assert.equal((await req('/api/community/posts/' + b.id)).status, 404);
});
test('private by default; expiring session-bound access, audited download approval', async () => {
  const { req, db } = await fixture();
  const create = async (roles: string[]) =>
    (
      (await (
        await req(
          '/api/admin/resources',
          {
            title: 'Policy',
            description: 'Guide',
            category: 'Research',
            kind: 'Document',
            body: 'Authorized material',
            roles,
          },
          'a',
        )
      ).json()) as any
    ).id;
  const privateId = await create([]);
  assert.equal((await req('/api/resources/' + privateId)).status, 404);
  const id = await create(['member']),
    url = '/api/resources/' + id;
  assert.equal((await req(url + '/access', { mode: 'download' })).status, 403);
  await req(url + '/download-request', {});
  const rid = db.prepare('SELECT id FROM resource_download_requests').get()!.id;
  await req(
    `/api/admin/resources/${id}/approve-download`,
    { requestId: rid, decision: 'approved' },
    'a',
  );
  const issued = (await (await req(url + '/access', { mode: 'download' })).json()) as any;
  assert.equal(await (await req(issued.url)).text(), 'Authorized material');
  assert.equal((await req(issued.url, undefined, 'b')).status, 403);
  assert.equal((await req(issued.url.replace(/exp=\d+/, 'exp=1'))).status, 403);
  assert.ok(Number(db.prepare('SELECT COUNT(*) AS n FROM resource_access_logs').get()?.n) >= 5);
});
