// Правила spec admin-clients (маска телефона, роли, ограничение аккаунта) — change add-admin-clients.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('maskPhoneForStaff hides the middle of a Tajik number', () => {
  assert.equal(d.maskPhoneForStaff('+992901234567'), '+992 90 *** ** 67');
  assert.equal(d.maskPhoneForStaff('+12025550123'), '*** 23');
  assert.ok(!d.maskPhoneForStaff('+992901234567').includes('12345'));
});

test('formatPhone groups the full number', () => {
  assert.equal(d.formatPhone('+992901234567'), '+992 90 123 45 67');
});

test('only accountant and admin reveal contacts and see bank details', () => {
  for (const r of ['accountant', 'admin']) { assert.equal(d.canRevealContacts(r), true); assert.equal(d.canSeeBankDetails(r), true); }
  for (const r of ['engineer', 'moderator', 'client']) { assert.equal(d.canRevealContacts(r), false); assert.equal(d.canSeeBankDetails(r), false); }
});

test('only admin restricts an account', () => {
  assert.equal(d.canRestrictAccount('admin'), true);
  for (const r of ['engineer', 'accountant', 'moderator', 'client']) assert.equal(d.canRestrictAccount(r), false);
});

test('assertAccountActive refuses a restricted account with 403 account_blocked', () => {
  assert.doesNotThrow(() => d.assertAccountActive({ blockedAt: null }));
  assert.doesNotThrow(() => d.assertAccountActive(null));
  assert.throws(() => d.assertAccountActive({ blockedAt: new Date() }), (e) => e.code === 'account_blocked' && e.status === 403);
});

test('restrictReason trims and checks 3..300 characters', () => {
  assert.equal(d.restrictReason('  Долг 634 сомони  '), 'Долг 634 сомони');
  assert.throws(() => d.restrictReason('  ab '), (e) => e.code === 'restrict_reason_length' && e.status === 400 && e.details.fields.reason === 'restrict_reason_length');
  assert.throws(() => d.restrictReason(''), (e) => e.code === 'restrict_reason_length');
  assert.equal(d.restrictReason('я'.repeat(300)).length, 300);
  assert.throws(() => d.restrictReason('я'.repeat(301)), (e) => e.code === 'restrict_reason_length');
});
