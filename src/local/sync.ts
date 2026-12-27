import { DeviceVault, type Change, type Store } from './vault';
import { analyse, type Raw } from './analytics';
const base = 'http://127.0.0.1:8765';
// This is the only networking module permitted in the private device entry.
async function local(path: string, init: RequestInit) {
  let r: Response;
  try {
    r = await fetch(base + path, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw Error(
      'Local connector unreachable. Check pairing origin, local-network permission, or use report import.',
    );
  }
  if (!r.ok)
    throw Error(
      r.status === 401
        ? 'Pair again: local authorization expired.'
        : 'Connector rejected the request. Check origin, code, and date range.',
    );
  return r.json();
}
export async function pair(code: string) {
  const v: any = await local('/v1/pair', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (typeof v.token !== 'string') throw Error('Invalid pairing response.');
  return v.token as string;
}
export const readAccount = (token: string) =>
  local('/v1/account', { headers: { authorization: 'Bearer ' + token } }) as Promise<Raw>;
export const accountKey = (a: Raw) => JSON.stringify([String(a.server), String(a.login)]);
export type Batch = {
  account: Raw;
  orders: Raw[];
  deals: Raw[];
  positions: Raw[] | null;
  through?: number;
  from?: number;
  version?: number;
};
export async function importBatch(
  vault: DeviceVault,
  b: Batch,
  source: 'connector' | 'report',
  expected?: string,
) {
  if (!b.account || !b.account.server || !b.account.login || !b.account.currency)
    throw Error('Account, broker server, and currency are required.');
  const account = accountKey(b.account);
  if (expected && expected !== account)
    throw Error('Account changed during synchronization. Nothing was imported.');
  const all: Change[] = [],
    remove: { store: Store; key: string }[] = [];
  const previous = (await vault.entries('Accounts')).find((x) => x.key === account)?.value || {};
  const samples = (previous.equity_samples || []).slice();
  if (source === 'connector' && Number.isFinite(b.account.equity) && b.through) {
    const time = new Date(b.through * 1000).toISOString(),
      sample = { time, equity: b.account.equity, balance: b.account.balance };
    if (samples.at(-1)?.time.slice(0, 10) === time.slice(0, 10)) samples.pop();
    samples.push(sample);
  }
  all.push({
    store: 'Accounts',
    key: account,
    value: {
      ...previous,
      ...b.account,
      equity_samples: samples.slice(-730),
      _source: source === 'report' && previous._source ? previous._source : source,
    },
  });
  const deals = new Map<string, Raw>();
  const prevDeals = await vault.entries('Deals');
  for (const d of prevDeals) if (d.value.account === account) deals.set(d.key, d.value);
  for (const [store, list] of [
    ['Orders', b.orders],
    ['Deals', b.deals],
    ['Positions', b.positions],
  ] as [Store, Raw[] | null][]) {
    if (list === null && store === 'Positions') continue;
    if (!Array.isArray(list) || list.length > 25000)
      throw Error('Unsupported or oversized record batch.');
    const old =
      store === 'Deals'
        ? deals
        : new Map(
            (await vault.entries(store))
              .filter((d) => d.value.account === account)
              .map((d) => [d.key, d.value]),
          );
    if (store === 'Positions') {
      const current = new Set(list.map((p) => JSON.stringify([account, String(p.ticket)])));
      for (const key of old.keys()) if (!current.has(key)) remove.push({ store, key });
    }
    for (const rec of list) {
      if (
        !/^\d+$/.test(String(rec.ticket)) ||
        (typeof rec.ticket === 'number' && !Number.isSafeInteger(rec.ticket))
      )
        throw Error('Invalid or lossy ticket ID. No records committed.');
      const key = JSON.stringify([account, String(rec.ticket)]),
        prior = old.get(key);
      const value =
        source === 'report' && prior?._source === 'connector'
          ? { ...rec, ...prior, report: rec.report }
          : { ...prior, ...rec, account, _source: source };
      all.push({ store, key, value });
      if (store === 'Deals') deals.set(key, value);
    }
  }
  const groups = analyse([...deals.values()]).positionGroups,
    groupKeys = new Set(groups.map((g) => JSON.stringify([account, g.id])));
  for (const prior of await vault.entries('TradeGroups'))
    if (prior.value.account === account && !groupKeys.has(prior.key))
      remove.push({ store: 'TradeGroups', key: prior.key });
  for (const g of groups)
    all.push({
      store: 'TradeGroups',
      key: JSON.stringify([account, g.id]),
      value: { ...g, account, derived: true },
    });
  if (source === 'connector') {
    all.push({
      store: 'SyncState',
      key: account,
      value: {
        account,
        from: b.from,
        through: b.through,
        at: new Date().toISOString(),
        ...(Array.isArray(b.positions)
          ? { open_position_tickets: b.positions.map((p) => p.ticket) }
          : {}),
      },
    });
  }
  await vault.write(all, [], remove);
  return { orders: b.orders.length, deals: b.deals.length, positions: b.positions?.length ?? null };
}
export async function sync(
  vault: DeviceVault,
  token: string,
  days: number,
  positions: boolean,
  incremental: boolean,
) {
  const a = await readAccount(token),
    key = accountKey(a),
    end = Math.floor(Date.now() / 1000),
    state = (await vault.entries('SyncState')).find((s) => s.key === key)?.value;
  let start = incremental && state?.through ? state.through - 300 : end - days * 86400;
  if (end - start > 31 * 86400)
    throw Error(
      'The previous checkpoint is over 31 days old. Backfill using a report before starting a new window.',
    );
  if (start >= end) start = end - 1;
  const b: any = await local(
    `/v1/history?from=${Math.max(0, start)}&to=${end}&positions=${positions ? 1 : 0}`,
    { headers: { authorization: 'Bearer ' + token } },
  );
  if (b.version !== 1 || b.through !== end || b.from !== start)
    throw Error('Connector returned an unexpected history interval.');
  return importBatch(vault, b, 'connector', key);
}
