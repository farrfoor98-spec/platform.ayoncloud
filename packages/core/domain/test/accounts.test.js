// Правила spec account-profile (SSH-ключи, реквизиты) и account-moderation → Approved account data change.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const sshpk = require('sshpk');
const d = require('../dist/index.js');

/** Открытый ключ в формате OpenSSH из ключа node:crypto. */
function sshPub(type, opts, comment = 'user@laptop') {
  const { publicKey } = generateKeyPairSync(type, opts);
  const k = sshpk.parseKey(publicKey.export({ type: 'spki', format: 'pem' }), 'pem');
  k.comment = comment;
  return k.toString('ssh');
}
const ed = sshPub('ed25519', {});

test('ed25519 key is accepted with SHA256 fingerprint', () => {
  const k = d.parseSshPublicKey(ed);
  assert.equal(k.type, 'ed25519');
  assert.match(k.fingerprint, /^SHA256:/);
  assert.equal(k.normalized.split(' ').length, 2);
});
test('ECDSA key is accepted', () => assert.equal(d.parseSshPublicKey(sshPub('ec', { namedCurve: 'P-256' })).type, 'ecdsa'));
test('RSA 2048 and 4096 are accepted', () => {
  assert.equal(d.parseSshPublicKey(sshPub('rsa', { modulusLength: 2048 })).bits, 2048);
  assert.equal(d.parseSshPublicKey(sshPub('rsa', { modulusLength: 4096 })).bits, 4096);
});
test('RSA 1024 is rejected as weak', () => assert.throws(() => d.parseSshPublicKey(sshPub('rsa', { modulusLength: 1024 })), { code: 'ssh_key_weak', status: 400 }));
test('private key is rejected', () => assert.throws(
  () => d.parseSshPublicKey('-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----'),
  { code: 'ssh_key_private' },
));
test('random text is rejected', () => assert.throws(() => d.parseSshPublicKey('hello world'), { code: 'ssh_key_invalid' }));
test('empty text is rejected', () => assert.throws(() => d.parseSshPublicKey('   '), { code: 'ssh_key_invalid' }));
test('same key with another comment has the same fingerprint and normalized form', () => {
  const [kind, body] = ed.split(' ');
  const a = d.parseSshPublicKey(ed);
  const b = d.parseSshPublicKey(`${kind} ${body} other@desktop`);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.normalized, b.normalized);
});
test('key name: trimmed, 1–100 chars', () => {
  assert.equal(d.normalizeSshKeyName('  Ноутбук '), 'Ноутбук');
  assert.throws(() => d.normalizeSshKeyName('  '), { code: 'field_required' });
  assert.throws(() => d.normalizeSshKeyName('x'.repeat(101)), { code: 'field_required' });
});

test('TIN 12345 is invalid, 9 digits are valid', () => {
  assert.deepEqual(d.checkCompanyDetails({ name: 'Памир Трейд', taxId: '12345', legalAddress: 'Душанбе' }), { taxId: 'tax_id_invalid' });
  assert.deepEqual(d.checkCompanyDetails({ name: 'Памир Трейд', taxId: '020012345', legalAddress: 'Душанбе' }), {});
});
test('bank details: bank, BIC and account are required, corr account is optional', () => {
  assert.deepEqual(d.checkBankDetails({ bankName: '', bic: ' ', account: '20202972100000000123' }), { 'bank.bankName': 'field_required', 'bank.bic': 'field_required' });
  assert.deepEqual(d.checkBankDetails({ bankName: 'Амонатбонк', bic: '350101626', account: '20202972100000000123' }), {});
  assert.equal(d.normalizeBankDetails({ bankName: ' Амонатбонк ', bic: '350101626', account: '1', corrAccount: '  ' }).corrAccount, null);
});
test('empty full name is rejected', () => assert.deepEqual(d.checkFullName('  '), { fullName: 'field_required' }));
test('company details change detection ignores spaces', () => {
  const before = { name: 'Памир Трейд', taxId: '020012345', legalAddress: 'Душанбе' };
  assert.equal(d.companyDetailsChanged(before, { name: ' Памир Трейд ' }), false);
  assert.equal(d.companyDetailsChanged(before, { legalAddress: 'Душанбе, Рудаки 1' }), true);
});

test('approved account with changes goes to review', () => assert.equal(d.afterProfileEdit('approved', true), 'pending'));
test('approved account without changes stays approved', () => assert.equal(d.afterProfileEdit('approved', false), 'approved'));
test('returned account waits for resubmit', () => assert.equal(d.afterProfileEdit('returned', true), 'returned'));
test('edit while pending is rejected', () => assert.throws(() => d.afterProfileEdit('pending', true), { code: 'profile_locked', status: 409 }));
