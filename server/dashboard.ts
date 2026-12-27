import { json, rows, row, type Context } from './core';
import { latest, eventSQL } from './macro';
import { feedSQL } from './community';
import { entitled } from './resources';
import { quota } from './eva';
import { standings } from './league';
export async function dashboard({ e, m, p, method }: Context) {
  if (p !== '/api/dashboard' || method !== 'GET') return;
  const [s, posts, events, credits, resource, scores, competition] = await Promise.all([
    latest(e),
    rows(e, feedSQL + ' ORDER BY p.pinned DESC,p.created_at DESC LIMIT 3'),
    rows(
      e,
      eventSQL + ' WHERE release_at>=? ORDER BY release_at LIMIT 3',
      new Date().toISOString(),
    ),
    quota(e, m.id),
    row(
      e,
      'SELECT title FROM resource_metadata r WHERE ' +
        entitled +
        ' ORDER BY created_at DESC LIMIT 1',
      m.role,
      m.role,
    ),
    standings(e, 'All time', 'Individuals'),
    row(
      e,
      'SELECT id,title,opens,closes FROM competitions WHERE closes>? ORDER BY opens LIMIT 1',
      new Date().toISOString(),
    ),
  ]);
  return json({
    quotes: s ? JSON.parse(s.quotes) : [],
    as_of: s?.as_of,
    posts,
    events,
    credits: credits.remaining,
    resource,
    competition,
    facts: s ? JSON.parse(s.facts) : [],
    rank: scores.find((x) => x.id === m.id)?.rank ?? null,
  });
}
