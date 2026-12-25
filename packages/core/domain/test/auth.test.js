// Сценарии из openspec/specs: phone-verification, client-auth, auth-sessions, client-onboarding.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

const at = (iso) => new Date(iso);
const MIN = 60_000;

test('phone with spaces is normalized', () => assert.equal(d.normalizePhone('+992 93 123-45-67'), '+992931234567'));
test('phone without plus is accepted', () => assert.equal(d.normalizePhone('992931234567'), '+992931234567'));
test('foreign phone is rejected', () => assert.equal(d.normalizePhone('+7 916 123 45 67'), null));
test('short phone is rejected', () => assert.equal(d.normalizePhone('+992 93 123 45'), null));
test('mask phone', () => assert.equal(d.maskPhone('+992931234567'), '+992*******67'));

test('otp code has 6 digits', () => { for (let i = 0; i < 50; i++) assert.match(d.generateOtpCode(), /^\d{6}$/); });

test('resend too early: 1 min after → wait 120 s', () => {
  assert.equal(d.otpResendWaitSeconds(at('2026-01-01T10:00:00Z'), at('2026-01-01T10:01:00Z')), 120);
});
test('resend after three minutes is allowed', () => {
  assert.equal(d.otpResendWaitSeconds(at('2026-01-01T10:00:00Z'), at('2026-01-01T10:03:00Z')), 0);
});

const fresh = (over = {}) => ({ expiresAt: at('2026-01-01T10:05:00Z'), attempts: 0, consumedAt: null, verifiedAt: null, ...over });
const now = at('2026-01-01T10:01:00Z');
test('right code ok', () => assert.equal(d.checkOtp(fresh(), true, now).result, 'ok'));
test('wrong code invalid', () => assert.deepEqual(d.checkOtp(fresh(), false, now), { result: 'invalid', attemptsAfter: 1 }));
test('fifth wrong attempt expires code', () => assert.deepEqual(d.checkOtp(fresh({ attempts: 4 }), false, now), { result: 'expired', attemptsAfter: 5 }));
test('right code after 5 attempts is expired', () => assert.equal(d.checkOtp(fresh({ attempts: 5 }), true, now).result, 'expired'));
test('expired code (6 minutes later)', () => assert.equal(d.checkOtp(fresh(), true, at('2026-01-01T10:06:00Z')).result, 'expired'));
test('consumed code', () => assert.equal(d.checkOtp(fresh({ consumedAt: now }), true, now).result, 'expired'));

test('dev code works outside production', () => assert.equal(d.devOtpCode({ NODE_ENV: 'development', AUTH_DEV_OTP_CODE: '000000' }), '000000'));
test('dev code never works in production', () => assert.equal(d.devOtpCode({ NODE_ENV: 'production', AUTH_DEV_OTP_CODE: '000000' }), null));
test('dev code is off by default', () => assert.equal(d.devOtpCode({ NODE_ENV: 'development' }), null));
test('start refused with dev code in production', () => assert.throws(() => d.assertNoDevOtpInProduction({ NODE_ENV: 'production', AUTH_DEV_OTP_CODE: '000000' })));
test('start allowed in production without dev code', () => assert.doesNotThrow(() => d.assertNoDevOtpInProduction({ NODE_ENV: 'production' })));

test('password of 8 chars is too short', () => assert.throws(() => d.assertPasswordStrong('12345678'), { code: 'password_too_short' }));
test('password of 12 chars is fine', () => assert.doesNotThrow(() => d.assertPasswordStrong('123456789012')));

test('four failures do not lock', () => assert.deepEqual(d.registerLoginFailure(3, now), { failedLoginCount: 4, lockedUntil: null }));
test('fifth failure locks for 15 minutes', () => {
  const r = d.registerLoginFailure(4, now);
  assert.equal(r.lockedUntil.getTime() - now.getTime(), 15 * MIN);
  assert.ok(d.isLoginLocked(r.lockedUntil, new Date(now.getTime() + 14 * MIN)));
  assert.ok(!d.isLoginLocked(r.lockedUntil, new Date(now.getTime() + 16 * MIN)));
});

const DAY = 24 * 60 * MIN;
const created = at('2026-01-01T09:00:00Z');
const sess = (kind, remember, lastSeenAt, over = {}) => ({ kind, remember, expiresAt: d.sessionHardExpiry(kind, remember, created), lastSeenAt, revokedAt: null, ...over });
test('remembered client active weekly lives until 90 days', () => {
  const s = sess('client', true, new Date(created.getTime() + 85 * DAY));
  assert.ok(d.isSessionAlive(s, new Date(created.getTime() + 89 * DAY)));
  assert.ok(!d.isSessionAlive(s, new Date(created.getTime() + 91 * DAY)));
});
test('remembered client idle 31 days must log in', () => {
  assert.ok(!d.isSessionAlive(sess('client', true, created), new Date(created.getTime() + 31 * DAY)));
});
test('not remembered client session ends after 12 hours', () => {
  const s = sess('client', false, created);
  assert.ok(d.isSessionAlive(s, new Date(created.getTime() + 11 * 60 * MIN)));
  assert.ok(!d.isSessionAlive(s, new Date(created.getTime() + 13 * 60 * MIN)));
});
test('staff session ends after 12 hours (end of shift)', () => {
  const s = sess('staff', false, new Date(created.getTime() + 12 * 60 * MIN - MIN));
  assert.ok(!d.isSessionAlive(s, new Date(created.getTime() + 12 * 60 * MIN + MIN)));
});
test('staff session ends after 1 hour idle', () => {
  assert.ok(!d.isSessionAlive(sess('staff', false, created), new Date(created.getTime() + 61 * MIN)));
});
test('revoked session is dead', () => assert.ok(!d.isSessionAlive(sess('client', true, created, { revokedAt: created }), created)));

test('17 years old is underage', () => assert.equal(d.ageOn(at('2008-06-02'), at('2026-06-01')), 17));
test('18th birthday', () => assert.equal(d.ageOn(at('2008-06-01'), at('2026-06-01')), 18));
test('tax id 12345 is invalid', () => assert.ok(!d.isValidTaxId('12345')));
test('tax id of 9 digits is valid', () => assert.ok(d.isValidTaxId('020012345')));
test('email normalized', () => assert.equal(d.normalizeEmail(' Alisher@Pamir-Trade.tj '), 'alisher@pamir-trade.tj'));

test('client cannot access admin route', () => assert.ok(!d.canAccess('client', 'client', { staff: ['admin'] })));
test('engineer cannot confirm payment', () => assert.ok(!d.canAccess('staff', 'engineer', { staff: ['accountant', 'admin'] })));
test('accountant can confirm payment', () => assert.ok(d.canAccess('staff', 'accountant', { staff: ['accountant', 'admin'] })));
test('staff cannot use client route', () => assert.ok(!d.canAccess('staff', 'admin', { client: true })));
test('mfa_pending cannot use client route', () => assert.ok(!d.canAccess('mfa_pending', 'client', { client: true })));

test('passport number: 9 digits or a letter and 8 digits', () => {
  for (const v of ['012345678', 'A01234567', 'a 01234567', 'а01234567', ' 012 345 678 ']) assert.ok(d.isValidPassportNumber(v), v);
  for (const v of ['A9874532', '12345678', '0123456789', 'AB1234567', 'Я01234567', '01234567A', '']) assert.ok(!d.isValidPassportNumber(v), v);
  assert.equal(d.normalizePassportNumber('а 01234567'), 'A01234567');
});
