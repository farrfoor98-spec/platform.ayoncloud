// openspec/changes/add-account-profile/specs/account-profile: Email change request, Email change confirmation.
// Обработчики и шаблоны писем о смене почты — без сети и базы.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HANDLERS } = require('../dist/handlers/index.js');
const { maskEmail } = require('../dist/handlers/email-change.handler.js');
const { renderMail, SUBJECT_MAX } = require('../dist/templates/index.js');

const urls = { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' };
const change = { userId: 'u1', oldEmail: 'alisher@mail.tj', newEmail: 'rahimov@pamir-trade.tj', token: 'tok_abc-123', expiresAt: new Date('2026-12-12T10:00:00Z'), locale: 'tg' };
const deps = (c = change) => ({ emailChange: async () => c });
const ev = (kind) => ({ id: 'e1', kind, aggregateId: 'ec-1', payload: {} });

test('email-change-requested: link to the new address, notice to the old one, separate recipients, user language', async () => {
  const msgs = await HANDLERS['email-change-requested'](ev('email-change-requested'), deps());
  assert.deepEqual(msgs.map((m) => [m.recipient, m.to, m.template, m.locale]), [
    ['user:u1:new-email', 'rahimov@pamir-trade.tj', 'email-change-confirm', 'tg'],
    ['user:u1', 'alisher@mail.tj', 'email-change-requested', 'tg'],
  ]);
  assert.equal(msgs[1].data.maskedEmail, 'r***@pamir-trade.tj');
  assert.doesNotMatch(JSON.stringify(msgs[1].data), /tok_abc|rahimov/);
});

test('email-changed: only the old address is notified, without the token', async () => {
  const msgs = await HANDLERS['email-changed'](ev('email-changed'), deps());
  assert.deepEqual(msgs.map((m) => [m.recipient, m.to, m.template]), [['user:u1', 'alisher@mail.tj', 'email-changed']]);
  assert.doesNotMatch(JSON.stringify(msgs), /tok_abc/);
});

test('unknown change gives no messages', async () => {
  assert.deepEqual(await HANDLERS['email-change-requested'](ev('email-change-requested'), deps(null)), []);
});

test('mask keeps first letter and domain', () => {
  assert.equal(maskEmail('rahimov@pamir-trade.tj'), 'r***@pamir-trade.tj');
  assert.equal(maskEmail('nope'), '***');
});

const mail = (template, data, locale = 'ru') => renderMail({ channel: 'email', recipient: 'user:u1', to: 'x@example.com', locale, template, data }, urls);

test('confirm mail: button goes to APP_URL confirm page with the token; validity is shown', () => {
  const m = mail('email-change-confirm', { newEmail: 'rahimov@pamir-trade.tj', token: 'tok_abc-123', expiresAt: change.expiresAt });
  assert.equal(m.subject, 'Подтвердите новую почту');
  for (const body of [m.html, m.text]) {
    assert.ok(body.includes('https://my.ayon.tj/profile/email/confirm?token=tok_abc-123'));
    assert.ok(body.includes('12.12.2026 15:00'));
    assert.ok(body.includes('Подтвердить почту'));
  }
});

test('notice mails: subjects from spec, no token, links only to AYON', () => {
  const r = mail('email-change-requested', { maskedEmail: 'r***@pamir-trade.tj' });
  assert.equal(r.subject, 'Запрошена смена почты');
  assert.ok(r.text.includes('Если это были не вы, смените пароль.'));
  assert.ok(r.text.includes('https://my.ayon.tj/profile'));
  const c = mail('email-changed', { maskedEmail: 'r***@pamir-trade.tj' });
  assert.equal(c.subject, 'Почта аккаунта изменена');
  for (const m of [r, c]) for (const href of m.html.match(/href="[^"]+"/g)) assert.match(href, /^href="https:\/\/my\.ayon\.tj/);
});

test('subjects stay within 60 characters in every language', () => {
  for (const locale of ['ru', 'tg', 'en']) {
    for (const m of [
      mail('email-change-confirm', { newEmail: 'a'.repeat(150) + '@example.tj', token: 't', expiresAt: new Date() }, locale),
      mail('email-change-requested', { maskedEmail: 'a***@example.tj' }, locale),
      mail('email-changed', { maskedEmail: 'a***@example.tj' }, locale),
    ]) assert.ok(m.subject.length <= SUBJECT_MAX, `${locale}: ${m.subject}`);
  }
});
