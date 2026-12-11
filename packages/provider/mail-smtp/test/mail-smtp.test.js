// openspec/changes/add-notifications: design решение 4, spec «Email format», «Retry on temporary failures», «Failed deliveries are visible».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SmtpMailGateway, parseFromAddress, classifySmtpError } = require('../dist/index.js');

const msg = { to: 'client@example.com', subject: 'Оплата получена', html: '<p>x</p>', text: 'x' };
const gw = (sendMail) => new SmtpMailGateway({ smtpUrl: 'smtps://u:PASS@smtp.example.com:465', mailFrom: 'no-reply@ayon.tj', transport: { sendMail } });

test('sender name is always AYON cloud', async () => {
  let sent;
  const r = await gw(async (m) => { sent = m; return { messageId: '<abc@ayon>' }; }).send(msg);
  assert.deepEqual(sent.from, { name: 'AYON cloud', address: 'no-reply@ayon.tj' });
  assert.equal(sent.text, 'x');
  assert.equal(r.messageId, '<abc@ayon>');
});
test('MAIL_FROM with a display name', () => {
  assert.deepEqual(parseFromAddress('"AYON cloud <s.saidov@ayonsmartsolution.tj>"'), { name: 'AYON cloud', address: 's.saidov@ayonsmartsolution.tj' });
  assert.equal(parseFromAddress('nobody'), null);
});
test('5xx reply (address rejected) is permanent', async () => {
  await assert.rejects(gw(async () => { throw Object.assign(new Error('550 no such user'), { responseCode: 550, command: 'RCPT TO' }); }).send(msg),
    (e) => e.permanent === true && /550/.test(e.message));
});
test('4xx reply is temporary', () => assert.equal(classifySmtpError({ responseCode: 421 }).permanent, false));
test('network error is temporary and the password is not in the error', async () => {
  await assert.rejects(gw(async () => { throw Object.assign(new Error('connect ECONNREFUSED u:PASS'), { code: 'ECONNECTION' }); }).send(msg),
    (e) => e.permanent === false && !/PASS/.test(e.message));
});
test('missing configuration is permanent', async () => {
  await assert.rejects(new SmtpMailGateway({ smtpUrl: '', mailFrom: '' }).send(msg), (e) => e.permanent === true);
});
