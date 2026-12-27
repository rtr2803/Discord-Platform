export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
let csrf = '';
export function setCSRF(s: string) {
  csrf = s;
}
export const demo = import.meta.env.DEV;
function demoKey() {
  let v = sessionStorage.getItem('oph.demo');
  if (!v) {
    v = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    sessionStorage.setItem('oph.demo', v);
  }
  return v;
}
export async function api<T = any>(path: string, data?: Record<string, unknown>): Promise<T> {
  if (!/^\/(api|auth)\//.test(path)) throw new Error('Invalid API path.');
  const h: Record<string, string> = {};
  if (demo) h['x-demo-session'] = demoKey();
  if (data) {
    h['content-type'] = 'application/json';
    h['x-csrf-token'] = csrf;
  }
  const r = await fetch(path, {
    method: data ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: h,
    body: data ? JSON.stringify(data) : undefined,
  });
  let v: any;
  try {
    v = await r.json();
  } catch {
    throw new ApiError(503, 'The workspace service is unavailable.');
  }
  if (!r.ok) throw new ApiError(r.status, v.error || 'Request failed.');
  return v;
}
export async function privateContent(path: string) {
  if (!path.startsWith('/api/resources/')) throw new Error('Invalid resource path.');
  const r = await fetch(path, {
    credentials: 'same-origin',
    headers: demo ? { 'x-demo-session': demoKey() } : {},
  });
  if (!r.ok) throw new Error('Resource authorization expired or access denied.');
  return r.blob();
}
