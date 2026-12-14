// DiskStorage (change add-support-tickets, задача 1.6): запись, чтение, удаление, ключ вне папки отклоняется.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DiskStorage, storageFromEnv } = require('../dist/index.js');

const dir = mkdtempSync(join(tmpdir(), 'ayon-storage-'));
const s = new DiskStorage(dir);

test('put, get, delete', async () => {
  await s.put('tickets/abc-1', Buffer.from('hello'), 'text/plain');
  assert.equal((await s.get('tickets/abc-1')).toString(), 'hello');
  await s.delete('tickets/abc-1');
  assert.equal(existsSync(join(dir, 'tickets', 'abc-1')), false);
  await s.delete('tickets/abc-1'); // повторное удаление — не ошибка
});
test('keys outside the folder are rejected', async () => {
  for (const k of ['../x', 'tickets/../../x', '/etc/passwd', 'C:\\x', 'a//b', '', 'tickets/./x']) {
    await assert.rejects(s.put(k, Buffer.from('x'), 'text/plain'), /storage:/, k);
  }
});
test('storageFromEnv: disk by default, s3 requires settings', () => {
  assert.ok(storageFromEnv({ STORAGE_DIR: dir }) instanceof DiskStorage);
  assert.throws(() => storageFromEnv({ STORAGE_PROVIDER: 's3' }), /S3_ENDPOINT/);
  assert.throws(() => storageFromEnv({ STORAGE_PROVIDER: 'ftp' }), /unknown/);
});
