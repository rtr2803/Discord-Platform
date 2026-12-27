import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeviceVault } from '../src/local/vault';
import { importBatch, type Batch } from '../src/local/sync';
test('account-scoped idempotent synchronization, position snapshot replacement and atomic checkpoint', async () => {
  const vault = await DeviceVault.create('fixture passphrase for local only');
  const b: Batch = {
    account: { login: '9', server: 'TestBroker', currency: 'EUR', equity: 1600 },
    orders: [{ ticket: '888888888888888888', type: 'raw', comment: 'original' }],
    deals: [
      {
        ticket: '9007199254740999',
        order: '888888888888888888',
        position_id: '777',
        external_id: 'abcd',
        time_msc: 1700000000123,
        type: 0,
        entry: 0,
        volume: 1,
        profit: 0,
        fee: 0,
        commission: -2,
        swap: 0,
        symbol: 'example.a',
      },
    ],
    positions: [{ ticket: '777', volume: 1 }],
    through: 1700001000,
    from: 1700000000,
  };
  await importBatch(vault, b, 'connector');
  await importBatch(vault, b, 'connector');
  assert.equal((await vault.entries('Deals')).length, 1);
  assert.equal((await vault.entries('Deals'))[0].value.external_id, 'abcd');
  await importBatch(vault, { ...b, account: { ...b.account, server: 'OtherBroker' } }, 'connector');
  assert.equal((await vault.entries('Deals')).length, 2);
  await importBatch(vault, { ...b, positions: [] }, 'connector');
  assert.equal((await vault.entries('Positions')).length, 1);
  const before = await vault.entries('SyncState');
  await assert.rejects(
    importBatch(vault, { ...b, through: 1800001000, deals: [{ ticket: 'wrong' }] }, 'connector'),
  );
  assert.deepEqual(await vault.entries('SyncState'), before);
  vault.lock();
});
