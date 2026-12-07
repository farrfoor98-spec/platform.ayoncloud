// Обработчик sms-otp-requested (spec phone-verification): ненужный код не отправляется, текст — из словаря.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sendOtpSms } = require('../dist/sms.js');

function gateway() {
  const sent = [];
  return { sent, id: 'stub', async send(phone, text) { sent.push({ phone, text }); } };
}
const ev = { id: 'e1', aggregateId: 'c1', payload: {} };

test('expired or consumed code is not sent', async () => {
  const sms = gateway();
  assert.equal(await sendOtpSms(ev, { readSmsEvent: async () => null }, sms), false);
  assert.equal(sms.sent.length, 0);
});

test('live code is sent in the client language', async () => {
  const sms = gateway();
  const otp = { readSmsEvent: async () => ({ challengeId: 'c1', phone: '+992911234567', code: '482913', purpose: 'register', locale: 'tg' }) };
  assert.equal(await sendOtpSms(ev, otp, sms), true);
  assert.deepEqual(sms.sent, [{ phone: '+992911234567', text: 'AYON: рамз 482913. Онро ба касе нагӯед.' }]);
});

// Обработчик account-review-returned (spec account-moderation → Return with comment).
const { sendReviewReturnedSms } = require('../dist/sms.js');

test('review returned: SMS goes to the owner phone without the moderator comment', async () => {
  const sms = gateway();
  const moderation = { readSmsEvent: () => ({ phone: '+992931234567', locale: 'ru' }) };
  assert.equal(await sendReviewReturnedSms({ id: 'e2', aggregateId: 'a1', payload: {} }, moderation, sms), true);
  assert.deepEqual(sms.sent, [{ phone: '+992931234567', text: 'AYON: проверьте данные в личном кабинете.' }]);
});

test('review returned without phone is not sent', async () => {
  const sms = gateway();
  assert.equal(await sendReviewReturnedSms({ id: 'e3', aggregateId: 'a1', payload: {} }, { readSmsEvent: () => null }, sms), false);
  assert.equal(sms.sent.length, 0);
});
