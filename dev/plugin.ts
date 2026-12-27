import type { Plugin } from 'vite';
import { mkdirSync, readFileSync, existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { database } from './database';
import { seedWorkspace } from './seed';
import { handle } from '../server/worker';
import { digest, now, random, day, type Env } from '../server/core';
// This adapter is Vite-only. Neither its authentication nor its fixtures can be deployed by Wrangler.
export function previewApi(): Plugin {
  return {
    name: 'isolated-development-workspace',
    apply: 'serve',
    configureServer(server) {
      const folder = '.arena/demo-sessions';
      mkdirSync(folder, { recursive: true });
      const active = new Map<string, ReturnType<typeof database> & { seedDay: string }>(),
        signingKey = random();
      for (const f of readdirSync(folder)) {
        if (
          /^[a-f0-9]{64}\.sqlite$/.test(f) &&
          Date.now() - statSync(folder + '/' + f).mtimeMs > 30 * 86400000
        )
          unlinkSync(folder + '/' + f);
      }
      server.httpServer?.once('close', () => {
        for (const x of active.values()) x.db.close();
      });
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (
          (['/device.html', '/device-sw.js'].includes(path) || /^\/assets\/[\w.-]+$/.test(path)) &&
          existsSync('dist' + path)
        ) {
          res.setHeader(
            'content-type',
            path.endsWith('.js')
              ? 'application/javascript'
              : path.endsWith('.css')
                ? 'text/css'
                : 'text/html',
          );
          res.setHeader('cache-control', 'no-cache');
          return res.end(readFileSync('dist' + path));
        }
        if (!/^\/(api|auth)\//.test(path)) return next();
        try {
          const token = req.headers['x-demo-session'];
          if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
            res.statusCode = 401;
            res.setHeader('content-type', 'application/json');
            return res.end(
              JSON.stringify({
                error:
                  'Open the labeled development workspace. Live Discord login requires Worker deployment.',
              }),
            );
          }
          const hash = await digest(token);
          let state = active.get(hash);
          if (!state) {
            if (active.size >= 16) {
              const first = active.keys().next().value!;
              active.get(first)?.db.close();
              active.delete(first);
            }
            const file = folder + '/' + hash + '.sqlite';
            if (!existsSync(file) && readdirSync(folder).length >= 256) {
              res.statusCode = 429;
              return res.end('{"error":"Demo workspace capacity reached."}');
            }
            state = { ...database(file), seedDay: '' };
            active.set(hash, state);
          }
          const { db, DB } = state;
          if (state.seedDay !== day()) {
            seedWorkspace(db);
            state.seedDay = day();
          }
          const id = 'guest-' + hash.slice(0, 16),
            guild = 'illustrative-workspace',
            devRole =
              process.env.OPHANIM_DEMO_ROLE === 'administrator' ? 'administrator' : 'member';
          if (!db.prepare('SELECT id FROM users WHERE id=?').get(id)) {
            db.prepare('INSERT INTO users(id,name,role) VALUES(?,?,?)').run(
              id,
              'Alex Morgan',
              devRole,
            );
            db.prepare('INSERT INTO discord_memberships VALUES(?,?,?)').run(id, guild, now());
          }
          db.prepare('UPDATE discord_memberships SET verified_at=? WHERE user_id=?').run(now(), id);
          db.prepare(
            'INSERT INTO sessions VALUES(?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET expires=excluded.expires',
          ).run(hash, id, random(), now() + 86400);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers))
            if (typeof v === 'string') headers.set(k, v);
          headers.set('cookie', '__Host-oph-session=' + token);
          const host = (headers.get('x-forwarded-host') || headers.get('host') || 'localhost')
              .split(',')[0]
              .trim(),
            origin = headers.get('origin');
          let expected =
            (headers.get('x-forwarded-proto')?.split(',')[0] === 'https' ? 'https://' : 'http://') +
            host;
          if (
            origin &&
            headers.get('sec-fetch-site') === 'same-origin' &&
            /^https:\/\/[\w-]+\.e2b\.app$/.test(origin)
          )
            expected = origin;
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const c of req) {
            size += c.length;
            if (size > 16384) {
              res.statusCode = 413;
              return res.end('{"error":"Request too large."}');
            }
            chunks.push(c);
          }
          const request = new Request(expected + req.url, {
            method: req.method,
            headers,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          });
          const env: Env = {
            DB,
            DISCORD_GUILD_ID: guild,
            RESOURCE_SIGNING_KEY: signingKey,
            APP_ORIGIN: expected,
          };
          const response = await handle(request, env);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch {
          res.statusCode = 503;
          res.end('{"error":"Development workspace unavailable."}');
        }
      });
    },
  };
}
