import {
  body,
  choice,
  text,
  integer,
  row,
  rows,
  stmt,
  json,
  fail,
  audit,
  type Context,
  type Env,
} from './core';
export async function standings(e: Env, period: string, mode: string) {
  const since =
    period === 'All time'
      ? ''
      : new Date(Date.now() - (period === 'Daily' ? 0 : period === 'Weekly' ? 6 : 29) * 86400000)
          .toISOString()
          .slice(0, 10);
  const by = mode === 'Clans' ? 'l.clan' : 'l.user_id';
  return rows(
    e,
    `WITH eligible AS (SELECT ${by} AS entity,${mode === 'Clans' ? 'l.clan' : 'u.name'} AS label,l.points,l.season,substr(l.submitted_at,1,10) AS date FROM leaderboard_scores l JOIN users u ON u.id=l.user_id WHERE l.submitted_at>=? ${mode === 'Clans' ? "AND l.clan<>''" : ''}),
 days AS (SELECT DISTINCT entity,date FROM eligible), islands AS (SELECT entity,julianday(date)-row_number() OVER(PARTITION BY entity ORDER BY date) AS island FROM days),
 lengths AS (SELECT entity,COUNT(*) AS len FROM islands GROUP BY entity,island), streaks AS (SELECT entity,MAX(len) AS streak FROM lengths GROUP BY entity),
 totals AS (SELECT entity AS id,label AS name,SUM(points) AS points,COUNT(DISTINCT season) AS seasons,COUNT(DISTINCT date) AS active_days FROM eligible GROUP BY entity),
 ranked AS (SELECT totals.*,streaks.streak,DENSE_RANK() OVER(ORDER BY points DESC) AS rank FROM totals JOIN streaks ON streaks.entity=totals.id)
 SELECT *,CASE WHEN rank=1 THEN 'Top researcher' WHEN streak>=5 THEN 'Five-day streak' ELSE 'Verified participant' END AS badge FROM ranked ORDER BY rank,name LIMIT 100`,
    since,
  );
}
export async function league({ e, m, p, r, u, method }: Context) {
  if (method === 'GET' && p === '/api/leaderboard')
    return json(
      await standings(
        e,
        choice(u.searchParams.get('period') || 'All time', [
          'Daily',
          'Weekly',
          'Monthly',
          'All time',
        ]),
        choice(u.searchParams.get('mode') || 'Individuals', ['Individuals', 'Clans']),
      ),
    );
  if (p === '/api/competitions' && method === 'GET')
    return json(
      await rows(
        e,
        'SELECT c.*,(SELECT COUNT(*) FROM competition_questions q WHERE q.competition_id=c.id) AS challenges FROM competitions c ORDER BY opens DESC LIMIT 40',
      ),
    );
  const match = p.match(/^\/api\/competitions\/([\w-]+)(?:\/(submit|dispute))?$/);
  if (match) {
    const [, id, a] = match,
      c = await row(e, 'SELECT * FROM competitions WHERE id=?', id);
    if (!c) fail(404, 'Competition not found.');
    if (!a && method === 'GET')
      return json({
        ...c,
        questions: await rows(
          e,
          'SELECT q.*,s.answer,s.awarded,s.review_note,s.dispute,s.id AS submission_id FROM competition_questions q LEFT JOIN competition_submissions s ON s.question_id=q.id AND s.user_id=? WHERE q.competition_id=? ORDER BY day',
          m.id,
          id,
        ),
      });
    if (a === 'submit' && method === 'POST') {
      const b = await body(r, ['questionId', 'answer']),
        q = await row(
          e,
          'SELECT * FROM competition_questions WHERE competition_id=? AND id=?',
          id,
          text(b.questionId, 100),
        );
      if (!q) fail(404, 'Question not found.');
      const start = Date.parse(c.opens) + (q.day - 1) * 86400000;
      if (
        c.published ||
        Date.now() < start ||
        Date.now() >= Math.min(Date.parse(c.closes), start + 86400000)
      )
        fail(409, 'This challenge is not open.');
      const restricted = await row(
        e,
        'SELECT user_id FROM competition_participants WHERE competition_id=? LIMIT 1',
        id,
      );
      if (
        restricted &&
        !(await row(
          e,
          'SELECT user_id FROM competition_participants WHERE competition_id=? AND user_id=?',
          id,
          m.id,
        ))
      )
        fail(403, 'You are not on this competition roster.');
      const result = await row(
        e,
        'INSERT INTO competition_submissions(id,question_id,user_id,answer,submitted_at) VALUES(?,?,?,?,?) ON CONFLICT(question_id,user_id) DO NOTHING RETURNING id',
        crypto.randomUUID(),
        q.id,
        m.id,
        text(b.answer, 1500),
        new Date().toISOString(),
      );
      if (!result) fail(409, 'Your answer was already submitted.');
      return json(result, 201);
    }
    if (a === 'dispute' && method === 'POST') {
      const b = await body(r, ['submissionId', 'reason']);
      const res = await row(
        e,
        'UPDATE competition_submissions SET dispute=? WHERE user_id=? AND id=? AND awarded IS NOT NULL AND question_id IN (SELECT id FROM competition_questions WHERE competition_id=?) RETURNING id',
        text(b.reason, 400),
        m.id,
        text(b.submissionId, 100),
        id,
      );
      if (!res) fail(404, 'Reviewed submission not found.');
      return json(res);
    }
  }
  if (p === '/api/admin/competitions' && method === 'POST') {
    const b = await body(r, ['title', 'description', 'opens', 'closes', 'participants']),
      id = crypto.randomUUID(),
      a = Date.parse(b.opens),
      z = Date.parse(b.closes);
    if (!Number.isFinite(a) || !Number.isFinite(z) || z <= a || z - a > 5 * 86400000)
      fail(400, 'Championships run from one to five days.');
    if (!Array.isArray(b.participants) || b.participants.length > 50)
      fail(400, 'Select a roster of up to 50 members.');
    await e.DB.batch([
      stmt(
        e,
        'INSERT INTO competitions(id,title,description,opens,closes) VALUES(?,?,?,?,?)',
        id,
        text(b.title, 140),
        text(b.description, 700),
        new Date(a).toISOString(),
        new Date(z).toISOString(),
      ),
      ...b.participants.map((v: any) =>
        stmt(
          e,
          'INSERT INTO competition_participants VALUES(?,?,?)',
          id,
          text(v.id, 100),
          text(v.clan || '', 40, 0),
        ),
      ),
      audit(e, m, 'competition.create', id),
    ]);
    return json({ id }, 201);
  }
  const adm = p.match(
    /^\/api\/admin\/competitions\/([\w-]+)\/(questions|review|publish|submissions)$/,
  );
  if (adm) {
    const [, id, a] = adm,
      c = await row(e, 'SELECT * FROM competitions WHERE id=?', id);
    if (!c) fail(404, 'Competition not found.');
    if (a === 'submissions' && method === 'GET')
      return json(
        await rows(
          e,
          'SELECT s.*,q.prompt,q.points,u.name FROM competition_submissions s JOIN competition_questions q ON q.id=s.question_id JOIN users u ON u.id=s.user_id WHERE q.competition_id=? ORDER BY s.submitted_at LIMIT 200',
          id,
        ),
      );
    if (method !== 'POST') return;
    if (a === 'questions') {
      const b = await body(r, ['id', 'day', 'prompt', 'points']);
      if (c.published) fail(409, 'Rankings are final.');
      const qid = b.id ? text(b.id, 100) : crypto.randomUUID();
      if (await row(e, 'SELECT id FROM competition_submissions WHERE question_id=?', qid))
        fail(409, 'Questions with submissions cannot be edited.');
      await e.DB.batch([
        stmt(
          e,
          'INSERT INTO competition_questions VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET day=excluded.day,prompt=excluded.prompt,points=excluded.points WHERE competition_id=excluded.competition_id',
          qid,
          id,
          integer(b.day, 1, 5),
          text(b.prompt, 800),
          integer(b.points, 1, 1000),
        ),
        audit(e, m, 'question.save', qid),
      ]);
      return json({ id: qid });
    }
    if (a === 'review') {
      const b = await body(r, ['submissionId', 'points', 'note']),
        s = await row(
          e,
          'SELECT s.id,q.points FROM competition_submissions s JOIN competition_questions q ON q.id=s.question_id WHERE s.id=? AND q.competition_id=?',
          text(b.submissionId, 100),
          id,
        );
      if (!s) fail(404, 'Submission not found.');
      await e.DB.batch([
        stmt(
          e,
          'UPDATE competition_submissions SET awarded=?,review_note=?,dispute=NULL WHERE id=?',
          integer(b.points, 0, s.points),
          text(b.note, 400),
          s.id,
        ),
        audit(e, m, 'score.review', s.id),
      ]);
      return json({ ok: true });
    }
    if (a === 'publish') {
      await body(r, []);
      if (
        Date.now() < Date.parse(c.closes) ||
        (await row(
          e,
          'SELECT s.id FROM competition_submissions s JOIN competition_questions q ON q.id=s.question_id WHERE q.competition_id=? AND s.awarded IS NULL',
          id,
        ))
      )
        fail(409, 'Close the competition and review all submissions before publishing.');
      await e.DB.batch([
        stmt(e, 'UPDATE competitions SET published=1 WHERE id=?', id),
        audit(e, m, 'ranking.publish', id),
      ]);
      return json({ ok: true });
    }
  }
}
