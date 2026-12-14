// Правила spec two-factor (код из приложения, резервные коды, код из Telegram) — change add-2fa.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

// RFC 6238, приложение B: ключ SHA-1 — ASCII «12345678901234567890», 8 цифр.
const RFC_KEY = Buffer.from('12345678901234567890');
const at = (sec) => new Date(sec * 1000);

test('totpCode matches RFC 6238 test vectors (SHA-1)', () => {
  for (const [t, code] of [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']]) {
    assert.equal(d.totpCode(RFC_KEY, d.totpStepAt(at(t)), 8), code, `T=${t}`);
  }
});

test('acceptTotpStep: window of ±1 step, no replay of the same or older step', () => {
  const now = at(1234567890);
  const step = d.totpStepAt(now);
  const code = d.totpCode(RFC_KEY, step);
  assert.equal(d.acceptTotpStep(RFC_KEY, code, now, null), step);
  assert.equal(d.acceptTotpStep(RFC_KEY, code, now, step), null, 'same code twice');
  assert.equal(d.acceptTotpStep(RFC_KEY, d.totpCode(RFC_KEY, step - 1), now, null), step - 1, 'previous step accepted');
  assert.equal(d.acceptTotpStep(RFC_KEY, d.totpCode(RFC_KEY, step - 1), now, step), null, 'older than last accepted');
  assert.equal(d.acceptTotpStep(RFC_KEY, d.totpCode(RFC_KEY, step - 2), now, null), null, 'outside the window');
  assert.equal(d.acceptTotpStep(RFC_KEY, '12345', now, null), null);
});

test('base32Decode reads the otplib secret format', () => {
  // «12345678901234567890» в base32
  assert.deepEqual(d.base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), RFC_KEY);
});

test('backup codes: 10 unique codes, normalized input', () => {
  const codes = d.generateBackupCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/);
  assert.equal(d.normalizeBackupCode(' K7M2P x9q4r '), 'k7m2px9q4r');
  assert.equal(d.normalizeBackupCode('k7m2p-x9q4'), null);
  assert.equal(d.normalizeBackupCode('k7m2p-x9q4o'), null, 'o is not in the alphabet');
  assert.equal(d.secondFactorKind('482 913'), 'app');
  assert.equal(d.secondFactorKind('k7m2p-x9q4r'), 'backup');
});

test('telegram code: 6 digits, 5 minutes, 5 attempts, once a minute', () => {
  assert.match(d.generateTelegramCode(), /^\d{6}$/);
  const now = new Date('2026-12-14T10:00:00Z');
  const expiresAt = d.telegramCodeExpiresAt(now);
  assert.equal(expiresAt.getTime() - now.getTime(), 5 * 60_000);
  assert.equal(d.telegramCodeState({ expiresAt, attempts: 0, consumedAt: null }, now), 'active');
  assert.equal(d.telegramCodeState({ expiresAt, attempts: 5, consumedAt: null }, now), 'attempts');
  assert.equal(d.telegramCodeState({ expiresAt, attempts: 0, consumedAt: null }, new Date(expiresAt.getTime())), 'expired');
  assert.equal(d.telegramCodeState({ expiresAt, attempts: 0, consumedAt: now }, now), 'consumed');
  assert.equal(d.canSendTelegramCode(new Date(now.getTime() - 59_000), now), false);
  assert.equal(d.canSendTelegramCode(new Date(now.getTime() - 60_000), now), true);
  assert.equal(d.canSendTelegramCode(null, now), true);
});
