import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helper';
test('roster, exactly-once answers, verified points and published rankings', async () => {
  const { req, db } = await fixture(),
    t = Date.now();
  const { id } = (await (
    await req(
      '/api/admin/competitions',
      {
        title: 'Five days',
        description: 'Research challenge',
        opens: new Date(t - 1000).toISOString(),
        closes: new Date(t + 86400000).toISOString(),
        participants: [{ id: 'm', clan: 'Orion' }],
      },
      'a',
    )
  ).json()) as any;
  const q = (await (
    await req(
      `/api/admin/competitions/${id}/questions`,
      { day: 1, prompt: 'Identify a catalyst.', points: 100 },
      'a',
    )
  ).json()) as any;
  const answer = { questionId: q.id, answer: 'Policy meeting' };
  assert.equal((await req(`/api/competitions/${id}/submit`, answer, 'b')).status, 403);
  const s = (await (await req(`/api/competitions/${id}/submit`, answer)).json()) as any;
  assert.equal((await req(`/api/competitions/${id}/submit`, answer)).status, 409);
  assert.equal(
    (
      await req(
        `/api/admin/competitions/${id}/review`,
        { submissionId: s.id, points: 85, note: 'Verified.' },
        'a',
      )
    ).status,
    200,
  );
  assert.deepEqual(await (await req('/api/leaderboard')).json(), []);
  db.prepare('UPDATE competitions SET closes=? WHERE id=?').run(new Date(t - 1).toISOString(), id);
  assert.equal((await req(`/api/admin/competitions/${id}/publish`, {}, 'a')).status, 200);
  assert.equal(((await (await req('/api/leaderboard?mode=Clans')).json()) as any[])[0].points, 85);
});
