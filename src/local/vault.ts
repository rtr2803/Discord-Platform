import { openDB, type IDBPDatabase } from 'idb';
export const stores = [
  'Accounts',
  'Orders',
  'Deals',
  'Positions',
  'TradeGroups',
  'Screenshots',
  'Notes',
  'Tags',
  'Strategies',
  'DailyReviews',
  'SessionReviews',
  'JournalSettings',
  'SyncState',
] as const;
export type Store = (typeof stores)[number];
export type Entry = { key: string; value: Record<string, any> };
export type Change = Entry & { store: Store };
type Keys = { enc: CryptoKey; index: CryptoKey };
type Sealed = { iv: string; ct: string };
type Header = { salt: string; proof: Sealed; version: 1 };
type Packet = { id: string; iv: string; ct: string };
const utf = new TextEncoder();
const namespace = 'ophanim:device:v1:';
const db = () =>
  openDB('ophanim-private-device', 1, {
    upgrade(d) {
      d.createObjectStore('Header');
      for (const name of stores) d.createObjectStore(name, { keyPath: 'id' });
    },
  });
export const to64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derive(pass: string, salt: string): Promise<Keys> {
  if (
    typeof pass !== 'string' ||
    pass.length < 12 ||
    pass.length > 512 ||
    bytes(salt).length !== 16
  )
    throw Error('Use a passphrase of 12–512 characters.');
  const material = await crypto.subtle.importKey('raw', utf.encode(pass), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const raw = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-512', salt: bytes(salt), iterations: 600000 },
      material,
      512,
    ),
  );
  try {
    return {
      enc: await crypto.subtle.importKey('raw', raw.slice(0, 32), 'AES-GCM', false, [
        'encrypt',
        'decrypt',
      ]),
      index: await crypto.subtle.importKey(
        'raw',
        raw.slice(32),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      ),
    };
  } finally {
    raw.fill(0);
  }
}
async function seal(k: CryptoKey, aad: string, v: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const content = utf.encode(JSON.stringify(v));
  try {
    return {
      iv: to64(iv),
      ct: to64(
        new Uint8Array(
          await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv, additionalData: utf.encode(namespace + aad) },
            k,
            content,
          ),
        ),
      ),
    };
  } finally {
    content.fill(0);
  }
}
async function unseal(k: CryptoKey, aad: string, p: Sealed) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes(p.iv), additionalData: utf.encode(namespace + aad) },
    k,
    bytes(p.ct),
  );
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } finally {
    new Uint8Array(plain).fill(0);
  }
}
export async function hasVault() {
  const d = await db();
  try {
    return !!(await d.get('Header', 'config'));
  } finally {
    d.close();
  }
}
// Conservative encoded-packet budget keeps every supported vault export below the 80 MiB restore limit.
const MAX_PACKET_BYTES = 56 * 1024 * 1024;
const packetBytes = (p?: Packet) => (p ? p.ct.length + p.iv.length + p.id.length + 96 : 0);
export class DeviceVault {
  private keys: Keys | null;
  private constructor(
    private d: IDBPDatabase,
    private header: Header,
    keys: Keys,
  ) {
    this.keys = keys;
  }
  static async create(pass: string) {
    const salt = to64(crypto.getRandomValues(new Uint8Array(16))),
      keys = await derive(pass, salt);
    const header: Header = { version: 1, salt, proof: await seal(keys.enc, 'proof', 'OPHANIM') },
      d = await db();
    try {
      await d.add('Header', header, 'config');
      return new DeviceVault(d, header, keys);
    } catch {
      d.close();
      throw Error('A vault already exists. Unlock it instead.');
    }
  }
  static async unlock(pass: string) {
    const d = await db();
    try {
      const h = (await d.get('Header', 'config')) as Header;
      if (h?.version !== 1) throw Error();
      const keys = await derive(pass, h.salt);
      if ((await unseal(keys.enc, 'proof', h.proof)) !== 'OPHANIM') throw Error();
      return new DeviceVault(d, h, keys);
    } catch {
      d.close();
      throw Error('Unable to unlock. Check your passphrase.');
    }
  }
  private key() {
    if (!this.keys) throw Error('Workspace locked.');
    return this.keys;
  }
  lock() {
    this.keys = null;
    this.d.close();
  }
  async entries(s: Store): Promise<Entry[]> {
    const k = this.key(),
      raw = (await this.d.getAll(s)) as Packet[];
    return Promise.all(raw.map((p) => unseal(k.enc, s + ':' + p.id, p)));
  }
  // Encrypt before opening the IDB transaction; async cryptography must not auto-close it.
  async write(
    changes: Change[],
    clear: Store[] = [],
    remove: { store: Store; key: string }[] = [],
  ) {
    const k = this.key();
    const packets = await Promise.all(
      changes.map(async ({ store, key, value }) => {
        if (!stores.includes(store) || !key || typeof value !== 'object')
          throw Error('Invalid private record.');
        const id = to64(
          new Uint8Array(await crypto.subtle.sign('HMAC', k.index, utf.encode(store + '\0' + key))),
        );
        return { store, p: { id, ...(await seal(k.enc, store + ':' + id, { key, value })) } };
      }),
    );
    const obsolete = await Promise.all(
      remove.map(async (x) => ({
        store: x.store,
        id: to64(
          new Uint8Array(
            await crypto.subtle.sign('HMAC', k.index, utf.encode(x.store + '\0' + x.key)),
          ),
        ),
      })),
    );
    this.key();
    const tx = this.d.transaction(['Header', ...stores], 'readwrite');
    const headerStore = tx.objectStore('Header');
    const h = await headerStore.get('config');
    if (h.salt !== this.header.salt) {
      tx.abort();
      await tx.done.catch(() => {});
      throw Error('The vault changed in another tab. Unlock again.');
    }
    let used: number | undefined = await headerStore.get('encodedBytes');
    if (used === undefined) {
      used = 0;
      for (const s of stores)
        for (const p of await tx.objectStore(s).getAll()) used += packetBytes(p);
    }
    for (const s of clear) {
      const target = tx.objectStore(s);
      for (const p of await target.getAll()) used -= packetBytes(p);
      await target.clear();
    }
    for (const x of obsolete) {
      const target = tx.objectStore(x.store);
      used -= packetBytes(await target.get(x.id));
      await target.delete(x.id);
    }
    for (const { store, p } of packets) {
      const target = tx.objectStore(store);
      used += packetBytes(p) - packetBytes(await target.get(p.id));
      await target.put(p);
    }
    if (used > MAX_PACKET_BYTES) {
      tx.abort();
      await tx.done.catch(() => {});
      throw Error(
        'Backup-safe capacity reached. Export a backup, then remove older screenshots before retrying. No changes were committed.',
      );
    }
    await headerStore.put(used, 'encodedBytes');
    await tx.done;
  }
  async save(store: Store, key: string, value: Record<string, any>) {
    await this.write([{ store, key, value }]);
  }
  async backup() {
    const k = this.key(),
      tx = this.d.transaction(['Header', ...stores], 'readonly');
    const header = await tx.objectStore('Header').get('config');
    if (header.salt !== this.header.salt)
      throw Error('The vault was replaced in another tab. Unlock it again before exporting.');
    const data = Object.fromEntries(
      await Promise.all(stores.map(async (s) => [s, await tx.objectStore(s).getAll()])),
    );
    await tx.done;
    return JSON.stringify({
      format: 'ophanim-encrypted-backup',
      version: 1,
      salt: this.header.salt,
      archive: await seal(k.enc, 'archive', { header: this.header, data }),
    });
  }
  static async restore(source: string, pass: string) {
    if (source.length > 80 * 1024 * 1024)
      throw Error('Backup exceeds the 80 MiB browser restore limit.');
    let h: Header, items: Record<Store, Packet[]>, keys: Keys;
    try {
      const b = JSON.parse(source);
      if (b.format !== 'ophanim-encrypted-backup' || b.version !== 1) throw Error();
      keys = await derive(pass, b.salt);
      const archive = await unseal(keys.enc, 'archive', b.archive);
      h = archive.header;
      items = archive.data;
      if (
        h.version !== 1 ||
        h.salt !== b.salt ||
        (await unseal(keys.enc, 'proof', h.proof)) !== 'OPHANIM' ||
        Object.keys(items).length !== stores.length
      )
        throw Error();
      for (const s of stores) {
        if (!Array.isArray(items[s])) throw Error();
        for (const p of items[s]) {
          const value = await unseal(keys.enc, s + ':' + p.id, p);
          if (typeof value.key !== 'string' || typeof value.value !== 'object') throw Error();
        }
      }
    } catch {
      throw Error('Backup verification failed. Your existing vault was not changed.');
    }
    const d = await db(),
      tx = d.transaction(['Header', ...stores], 'readwrite');
    try {
      const byteCount = Object.values(items).reduce(
        (n, packets) => n + packets.reduce((v, p) => v + packetBytes(p), 0),
        0,
      );
      await tx.objectStore('Header').put(byteCount, 'encodedBytes');
      await tx.objectStore('Header').put(h, 'config');
      for (const s of stores) {
        const store = tx.objectStore(s);
        await store.clear();
        for (const p of items[s]) await store.add(p);
      }
      await tx.done;
      return new DeviceVault(d, h, keys);
    } catch (e) {
      d.close();
      throw e;
    }
  }
}
