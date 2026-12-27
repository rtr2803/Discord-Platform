export type Role = 'member' | 'mentor' | 'moderator' | 'administrator';
export type Member = { id: string; name: string; role: Role; csrf: string; verified_at: number };
export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  VAULT?: R2Bucket;
  AI?: { run: (model: string, input: unknown) => Promise<any> };
  APP_ORIGIN?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_ADMIN_ROLE_ID?: string;
  DISCORD_MOD_ROLE_ID?: string;
  DISCORD_MENTOR_ROLE_ID?: string;
  RESOURCE_SIGNING_KEY?: string;
  APPROVED_FREE_MODEL?: string;
  CLOUDFLARE_FREE_PLAN_CONFIRMED?: string;
}
export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function fail(n: number, s: string): never {
  throw new Fault(n, s);
}
export const stmt = (e: Env, q: string, ...p: unknown[]) => e.DB.prepare(q).bind(...p);
export const row = <T = Record<string, any>>(e: Env, q: string, ...p: unknown[]) =>
  stmt(e, q, ...p).first<T>();
export const rows = async <T = Record<string, any>>(e: Env, q: string, ...p: unknown[]) =>
  (await stmt(e, q, ...p).all<T>()).results;
export const run = (e: Env, q: string, ...p: unknown[]) => stmt(e, q, ...p).run();
export const audit = (e: Env, m: Member, action: string, id: string) =>
  stmt(e, 'INSERT INTO audit_logs(actor,action,object_id) VALUES(?,?,?)', m.id, action, id);
export const now = () => Math.floor(Date.now() / 1000);
export const day = () => new Date().toISOString().slice(0, 10);
export const hex = (a: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(a as ArrayBuffer))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (s: string) =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  });
export function cookie(r: Request, name: string) {
  return (
    (r.headers.get('cookie') || '')
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(name + '='))
      ?.slice(name.length + 1) || ''
  );
}
export function role(m: Member, ...allowed: Role[]) {
  if (!allowed.includes(m.role)) fail(403, 'This action requires additional permissions.');
}
export async function body(r: Request, keys: string[], limit = 8192): Promise<Record<string, any>> {
  if (!r.headers.get('content-type')?.startsWith('application/json'))
    fail(415, 'Send application/json.');
  if (Number(r.headers.get('content-length')) > limit) fail(413, 'Request is too large.');
  const stream = r.body?.getReader();
  if (!stream) fail(400, 'Missing request body.');
  let n = 0;
  const parts: Uint8Array[] = [];
  while (true) {
    const x = await stream.read();
    if (x.done) break;
    n += x.value.length;
    if (n > limit) {
      await stream.cancel();
      fail(413, 'Request is too large.');
    }
    parts.push(x.value);
  }
  let v;
  try {
    v = JSON.parse(await new Blob(parts as BlobPart[]).text());
  } catch {
    fail(400, 'Invalid JSON.');
  }
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !keys.includes(k))
  )
    fail(400, 'Unexpected request fields.');
  return v;
}
export function text(v: unknown, max = 2000, min = 1) {
  if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max)
    fail(400, 'Text is missing or outside the allowed length.');
  return v.trim();
}
export function choice<T extends string>(v: unknown, opts: readonly T[]): T {
  if (!opts.includes(v as T)) fail(400, 'Unsupported selection.');
  return v as T;
}
export function integer(v: unknown, min: number, max: number) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    fail(400, 'Number outside the permitted range.');
  return v;
}
export async function rate(e: Env, key: string, max: number, seconds = 60) {
  const t = Math.floor(now() / seconds);
  const x = await row(
    e,
    'INSERT INTO rate_windows(key,n,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 WHERE n<? RETURNING n',
    key + ':' + t,
    (t + 1) * seconds,
    max,
  );
  if (!x) fail(429, 'Request limit reached. Please try again later.');
}
export function sameOrigin(r: Request, e: Env) {
  if (!e.APP_ORIGIN || r.headers.get('origin') !== e.APP_ORIGIN)
    fail(403, 'Origin verification failed.');
}
export type Context = { r: Request; e: Env; m: Member; p: string; u: URL; method: string };
