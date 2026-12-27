import fs from 'node:fs';
import { createHash } from 'node:crypto';
const m = JSON.parse(fs.readFileSync('dist/.vite/manifest.json'));
const files = new Set(['/device.html', '/fonts/inter.woff2', '/fonts/mono.woff2']);
const visit = (k) => {
  const c = m[k];
  files.add('/' + c.file);
  for (const f of c.css || []) files.add('/' + f);
  for (const i of c.imports || []) visit(i);
};
visit('device.html');
const key =
  'oph-device-' +
  createHash('sha256')
    .update(JSON.stringify([...files]))
    .digest('hex')
    .slice(0, 12);
fs.writeFileSync(
  'dist/device-sw.js',
  `const key=${JSON.stringify(key)},files=${JSON.stringify([...files])};self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('oph-device-')&&k!==key).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method==='GET'&&u.origin===self.location.origin&&files.includes(u.pathname)&&!u.search)e.respondWith(caches.open(key).then(c=>c.match(u.pathname)).then(r=>r||fetch(e.request)))});`,
);
