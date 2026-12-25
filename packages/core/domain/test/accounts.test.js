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

// ---- документы (change add-identity-documents)
const bytes = { jpg: [0xff, 0xd8, 0xff, 0xe0], png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], exe: [0x4d, 0x5a, 0x90, 0x00] };
const head = (k) => Uint8Array.from(bytes[k]);
test('passport photo: JPG and PNG only; certificate also PDF; renamed executable rejected', () => {
  assert.equal(d.assertDocument(head('jpg'), 10, 'passport_front'), 'jpg');
  assert.equal(d.assertDocument(head('png'), 10, 'passport_back'), 'png');
  assert.throws(() => d.assertDocument(head('pdf'), 10, 'passport_front'), { code: 'document_photo_type', status: 422 });
  assert.equal(d.assertDocument(head('pdf'), 10, 'company_certificate'), 'pdf');
  assert.throws(() => d.assertDocument(head('exe'), 10, 'company_certificate'), { code: 'document_type', status: 422 });
  assert.throws(() => d.assertDocument(new TextEncoder().encode('text'), 10, 'company_certificate'), { code: 'document_type' });
});
test('document size: 10 MB is fine, one byte more is not', () => {
  assert.equal(d.assertDocument(head('jpg'), 10 * 1024 * 1024, 'passport_front'), 'jpg');
  assert.throws(() => d.assertDocument(head('jpg'), 10 * 1024 * 1024 + 1, 'passport_front'), { code: 'document_too_large', status: 413 });
});
test('missing documents by account kind', () => {
  assert.deepEqual(d.missingDocumentFields('person', ['passport_front']), { 'documents.passportBack': 'document_required' });
  assert.deepEqual(d.missingDocumentFields('company', []), { 'documents.companyCertificate': 'document_required' });
  assert.deepEqual(d.missingDocumentFields('company', d.givenDocuments({ companyCertificate: 'x' })), {});
});
