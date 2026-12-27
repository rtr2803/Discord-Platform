import { body, choice, text, role, rows, row, stmt, json, fail, audit, type Context } from './core';
export const feedSQL =
  'SELECT p.id,p.title,p.body,p.category,p.tags,p.pinned,p.created_at,u.name,u.role,u.id AS author,(SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.hidden=0) AS replies FROM posts p JOIN users u ON u.id=p.author WHERE p.hidden=0';
export async function community({ p, u, r, e, m, method }: Context) {
  if (method === 'GET' && p === '/api/community/feed') {
    const q = (u.searchParams.get('q') || '').slice(0, 90),
      cat = u.searchParams.get('category') || '';
    return json(
      await rows(
        e,
        feedSQL +
          " AND (p.title LIKE ? OR p.body LIKE ? OR p.tags LIKE ?) AND (?='' OR p.category=?) ORDER BY p.pinned DESC,p.created_at DESC LIMIT 75",
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
        cat,
        cat,
      ),
    );
  }
  if (method === 'POST' && p === '/api/community/posts') {
    const b = await body(r, ['title', 'body', 'category', 'tags']);
    const id = crypto.randomUUID(),
      cat = choice(b.category, [
        'Discussion',
        'Research',
        'Education',
        'Competition',
        'Announcement',
      ]);
    if (cat === 'Announcement') role(m, 'administrator', 'moderator');
    await e.DB.batch([
      stmt(
        e,
        'INSERT INTO posts(id,author,title,body,category,tags) VALUES(?,?,?,?,?,?)',
        id,
        m.id,
        text(b.title, 140),
        text(b.body, 3500),
        cat,
        text(b.tags || '', 100, 0),
      ),
      ...(cat === 'Announcement'
        ? [stmt(e, 'INSERT INTO announcements(id,title,body) VALUES(?,?,?)', id, b.title, b.body)]
        : []),
    ]);
    return json({ id }, 201);
  }
  let match = p.match(/^\/api\/community\/posts\/([\w-]+)(?:\/(comments|moderate))?$/);
  if (match) {
    const [, id, action] = match;
    const post = await row(e, feedSQL + ' AND p.id=?', id);
    if (!post) fail(404, 'Post not found.');
    if (method === 'GET' && !action)
      return json({
        ...post,
        comments: await rows(
          e,
          'SELECT c.id,c.body,c.created_at,u.name,u.role FROM comments c JOIN users u ON u.id=c.author WHERE c.post_id=? AND c.hidden=0 ORDER BY c.created_at LIMIT 150',
          id,
        ),
      });
    if (method === 'POST' && action === 'comments') {
      const b = await body(r, ['body']);
      await e.DB.batch([
        stmt(
          e,
          'INSERT INTO comments(id,post_id,author,body) VALUES(?,?,?,?)',
          crypto.randomUUID(),
          id,
          m.id,
          text(b.body, 1500),
        ),
        ...(post.author !== m.id
          ? [
              stmt(
                e,
                'INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)',
                post.author,
                'New community reply',
                m.name + ' replied to ' + post.title,
              ),
            ]
          : []),
      ]);
      return json({ ok: true }, 201);
    }
    if (method === 'POST' && action === 'moderate') {
      role(m, 'administrator', 'moderator');
      const b = await body(r, ['action']);
      const a = choice(b.action, ['pin', 'unpin', 'hide']);
      await e.DB.batch([
        stmt(
          e,
          `UPDATE posts SET ${a === 'hide' ? 'hidden=1' : 'pinned=?'} WHERE id=?`,
          ...(a === 'hide' ? [id] : [a === 'pin' ? 1 : 0, id]),
        ),
        audit(e, m, 'post.' + a, id),
        ...(a === 'hide' ? [stmt(e, 'DELETE FROM announcements WHERE id=?', id)] : []),
      ]);
      return json({ ok: true });
    }
  }
  const comment = p.match(/^\/api\/community\/comments\/([\w-]+)\/moderate$/);
  if (comment && method === 'POST') {
    role(m, 'administrator', 'moderator');
    const b = await body(r, ['action']);
    choice(b.action, ['hide']);
    if (!(await row(e, 'SELECT id FROM comments WHERE id=?', comment[1])))
      fail(404, 'Comment not found.');
    await e.DB.batch([
      stmt(e, 'UPDATE comments SET hidden=1 WHERE id=?', comment[1]),
      audit(e, m, 'comment.hide', comment[1]),
    ]);
    return json({ ok: true });
  }
  if (method === 'GET' && p === '/api/notifications')
    return json(
      await rows(
        e,
        'SELECT id,title,body,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 40',
        m.id,
      ),
    );
  match = p.match(/^\/api\/community\/profiles\/([\w-]+)$/);
  if (method === 'GET' && match) {
    const profile = await row(e, 'SELECT id,name,role,created_at FROM users WHERE id=?', match[1]);
    if (!profile) fail(404, 'Member not found.');
    return json({
      ...profile,
      activity: await rows(
        e,
        feedSQL + ' AND p.author=? ORDER BY p.created_at DESC LIMIT 10',
        match[1],
      ),
    });
  }
  if (method === 'GET' && p === '/api/admin/overview')
    return json({
      members: (await row(e, 'SELECT COUNT(*) AS n FROM users'))?.n,
      posts: (await row(e, 'SELECT COUNT(*) AS n FROM posts WHERE hidden=0'))?.n,
      resources: (await row(e, 'SELECT COUNT(*) AS n FROM resource_metadata'))?.n,
      requests: await rows(
        e,
        "SELECT d.id,d.resource_id,r.title,u.name,d.status FROM resource_download_requests d JOIN resource_metadata r ON r.id=d.resource_id JOIN users u ON u.id=d.user_id WHERE d.status='pending' ORDER BY d.created_at LIMIT 100",
      ),
      users: await rows(
        e,
        'SELECT u.id,u.name,u.role,COALESCE(c.suspended,0) AS suspended,c.role_ceiling FROM users u LEFT JOIN member_controls c ON c.user_id=u.id ORDER BY created_at DESC LIMIT 100',
      ),
    });
  if (method === 'GET' && p === '/api/admin/audit')
    return json(await rows(e, 'SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100'));
}
