// Шифрование файлов (change add-identity-documents).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { FieldCrypto } = require('../dist/index.js');

const c = new FieldCrypto({ encryptionKey: randomBytes(32), indexKey: randomBytes(32) });
test('file round-trip returns the same bytes, including an empty file', () => {
  for (const b of [randomBytes(100_000), Buffer.alloc(0)]) assert.deepEqual(c.decryptBytes(c.encryptBytes(b)), b);
});
test('changed or foreign file is not decrypted', () => {
  const s = c.encryptBytes(Buffer.from('passport'));
  s[s.length - 1] ^= 1;
  assert.throws(() => c.decryptBytes(s));
  assert.throws(() => c.decryptBytes(Buffer.from('plain')), /Unknown encrypted file format/);
});
