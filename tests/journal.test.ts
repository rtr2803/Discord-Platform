import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeviceVault, stores, hasVault } from '../src/local/vault';
import { openDB } from 'idb';
test('device records and screenshots survive lock/reopen; encrypted authenticated backup restores transactionally', async () => {
  const pass = 'correct fixture passphrase';
  let v = await DeviceVault.create(pass);
  assert.ok(await hasVault());
  await v.write([
    { store: 'Notes', key: 'private-ticket', value: { body: 'secret journal note' } },
    { store: 'Screenshots', key: 'img', value: { data: 'private-pixels' } },
  ]);
  const d = await openDB('ophanim-private-device', 1);
  assert.equal(d.objectStoreNames.length, stores.length + 1);
  const disk = JSON.stringify(await d.getAll('Notes'));
  assert.ok(!disk.includes('private-ticket') && !disk.includes('secret journal note'));
  d.close();
  const backup = await v.backup();
  assert.ok(!backup.includes('private-pixels'));
  v.lock();
  await assert.rejects(DeviceVault.unlock('an incorrect password'));
  v = await DeviceVault.unlock(pass);
  assert.equal((await v.entries('Screenshots'))[0].value.data, 'private-pixels');
  await v.write([], ['Notes']);
  v.lock();
  const bad = JSON.parse(backup);
  bad.archive.ct = bad.archive.ct.slice(8);
  await assert.rejects(DeviceVault.restore(JSON.stringify(bad), pass));
  v = await DeviceVault.restore(backup, pass);
  assert.equal((await v.entries('Notes'))[0].value.body, 'secret journal note');
  v.lock();
});
