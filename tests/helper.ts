import { database } from '../dev/database';
import { digest, now, random, type Env } from '../server/core';
import { handle } from '../server/worker';
export async function fixture() {
  const { db, DB } = database(),
    origin = 'https://workspace.test';
  const e: Env = {
    DB,
    APP_ORIGIN: origin,
    DISCORD_GUILD_ID: 'test',
    RESOURCE_SIGNING_KEY: random(),
  };
  const sessions: Record<string, string> = {};
  for (const [id, role] of [
    ['m', 'member'],
    ['a', 'administrator'],
    ['b', 'member'],
  ]) {
    const tok = random();
    sessions[id] = tok;
    db.prepare('INSERT INTO users(id,name,role) VALUES(?,?,?)').run(id, id, role);
    db.prepare('INSERT INTO discord_memberships VALUES(?,?,?)').run(id, 'test', now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(
      await digest(tok),
      id,
      'csrf',
      now() + 3000,
    );
  }
  const req = (p: string, v?: any, as = 'm') =>
    handle(
      new Request(origin + p, {
        method: v ? 'POST' : 'GET',
        headers: {
          cookie: '__Host-oph-session=' + sessions[as],
          origin,
          'content-type': 'application/json',
          'x-csrf-token': 'csrf',
        },
        body: v ? JSON.stringify(v) : undefined,
      }),
      e,
    );
  return { e, db, req };
}
