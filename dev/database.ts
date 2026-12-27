import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
export function database(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
  for (const name of readdirSync('migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    if (db.prepare('SELECT name FROM migrations WHERE name=?').get(name)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync('migrations/' + name, 'utf8'));
      db.prepare('INSERT INTO migrations VALUES(?)').run(name);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  function prepare(sql: string, args: any[] = []): any {
    return {
      bind: (...a: any[]) => prepare(sql, a),
      first: async () => db.prepare(sql).get(...args) || null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
      _run: () => db.prepare(sql).run(...args),
    };
  }
  return {
    db,
    DB: {
      prepare,
      batch: async (s: any[]) => {
        db.exec('BEGIN');
        try {
          const out = s.map((q) => q._run());
          db.exec('COMMIT');
          return out;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      },
    } as unknown as D1Database,
  };
}
