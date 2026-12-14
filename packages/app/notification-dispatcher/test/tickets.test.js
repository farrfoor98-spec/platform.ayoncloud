// openspec/changes/add-support-tickets/specs/support: Staff learn about tickets, Overdue reminder, Reopen and auto-close;
// design, решение 11. Кому, какой шаблон и что в письмах и Telegram нет текста сообщений.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HANDLERS } = require('../dist/handlers/index.js');
const { renderMail, renderStaff } = require('../dist/templates/index.js');

const urls = { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' };
const now = new Date('2026-12-14T09:35:00Z');
const owners = [{ userId: 'o1', email: 'owner@example.com', locale: 'ru' }, { userId: 'o2', email: 'owner2@example.com', locale: 'en' }];
const author = { userId: 'u1', email: 'alisher@example.com', locale: 'tg' };
const ticket = (over = {}) => ({
  ticketId: 't1', number: 311, subject: 'Не открывается почта на pamir-trade.tj', accountId: 'a1', accountName: 'ООО Памир Трейд',
  status: 'new', waitingSince: new Date('2026-12-14T09:00:00Z'), author, ...over,
});
const deps = (over = {}) => ({ owners: async () => owners, ticket: async () => ticket(), ...over });
const ev = (kind, payload = {}) => ({ id: 'e1', kind, aggregateId: 't1', payload });
/** Текст сообщений обращения — в событиях его нет, но проверяем, что и в данные он не утёк. */
const SECRET_TEXT = /С 12:40 сайт выдаёт 502|пароль|password/i;
const hrefs = (m) => [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);

test('ticket-created → Telegram: number, subject, account and admin link', async () => {
  const msgs = await HANDLERS['ticket-created'](ev('ticket-created'), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.template]), [['staff_chat', 'staff', 'staff-ticket-created']]);
  assert.equal(renderStaff(msgs[0], urls), 'Новое обращение №311: Не открывается почта на pamir-trade.tj — ООО Памир Трейд\nhttps://admin.ayon.tj/tickets/311');
});

test('client reply → Telegram, no email', async () => {
  const msgs = await HANDLERS['ticket-replied'](ev('ticket-replied', { byStaff: false, messageId: 'm1' }), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.template]), [['staff_chat', 'staff-ticket-replied']]);
  assert.match(renderStaff(msgs[0], urls), /^Ответ клиента в обращении №311: /);
});

test('staff reply → email to the ticket author in their language, subject and button, no reply text', async () => {
  const msgs = await HANDLERS['ticket-replied'](ev('ticket-replied', { byStaff: true, messageId: 'm2' }), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.template, m.locale]), [['email', 'user:u1', 'ticket-replied', 'tg']]);
  assert.deepEqual(Object.keys(msgs[0].data).sort(), ['number', 'subject']);
  const ru = renderMail({ ...msgs[0], locale: 'ru' }, urls);
  assert.equal(ru.subject, 'Ответ по обращению №311');
  assert.match(ru.text, /Не открывается почта на pamir-trade\.tj/);
  assert.match(ru.html, /Открыть обращение/);
  assert.doesNotMatch(ru.text + ru.html, SECRET_TEXT);
  assert.deepEqual(hrefs(ru), ['https://my.ayon.tj/support/311']);
});

test('no author (old row) → email to account owners', async () => {
  const msgs = await HANDLERS['ticket-replied'](ev('ticket-replied', { byStaff: true }), deps({ ticket: async () => ticket({ author: null }) }));
  assert.deepEqual(msgs.map((m) => m.recipient), ['user:o1', 'user:o2']);
});

test('ticket-overdue → Telegram «ждёт ответа 35 мин»; answered by now → nothing', async () => {
  const msgs = await HANDLERS['ticket-overdue'](ev('ticket-overdue'), deps({ ticket: async () => ticket({ number: 312 }) }), now);
  assert.deepEqual(msgs.map((m) => [m.channel, m.template]), [['staff_chat', 'staff-ticket-overdue']]);
  assert.match(renderStaff(msgs[0], urls), /^Обращение №312 ждёт ответа 35 мин: /);
  const later = await HANDLERS['ticket-overdue'](ev('ticket-overdue'), deps({ ticket: async () => ticket({ waitingSince: new Date('2026-12-14T07:20:00Z') }) }), now);
  assert.match(renderStaff(later[0], urls), /ждёт ответа 2 ч 15 мин/);
  const answered = await HANDLERS['ticket-overdue'](ev('ticket-overdue'), deps({ ticket: async () => ticket({ status: 'waiting_client', waitingSince: null }) }), now);
  assert.deepEqual(answered, []);
});

test('ticket-auto-closed → email «Обращение №311 закрыто» with the open button', async () => {
  const msgs = await HANDLERS['ticket-auto-closed'](ev('ticket-auto-closed'), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.template]), [['email', 'user:u1', 'ticket-auto-closed']]);
  const mail = renderMail({ ...msgs[0], locale: 'ru' }, urls);
  assert.equal(mail.subject, 'Обращение №311 закрыто');
  assert.deepEqual(hrefs(mail), ['https://my.ayon.tj/support/311']);
  for (const locale of ['tg', 'en']) assert.ok(renderMail({ ...msgs[0], locale }, urls).subject.includes('311'));
});

test('subject with HTML is escaped in the email', async () => {
  const msgs = await HANDLERS['ticket-replied'](ev('ticket-replied', { byStaff: true }), deps({ ticket: async () => ticket({ subject: '<img src=x onerror=alert(1)>' }) }));
  const mail = renderMail(msgs[0], urls);
  assert.doesNotMatch(mail.html, /<img/);
});

test('unknown ticket → no messages', async () => {
  for (const k of ['ticket-created', 'ticket-replied', 'ticket-overdue', 'ticket-auto-closed']) {
    assert.deepEqual(await HANDLERS[k](ev(k), deps({ ticket: async () => null }), now), []);
  }
});
