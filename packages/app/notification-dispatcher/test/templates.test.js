// openspec/changes/add-notifications/specs/notifications: Email format, No secrets in messages, Links only to AYON, Recipient language.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mailText } = require('@ayon/dictionary');
const { renderMail, renderStaff, SUBJECT_MAX } = require('../dist/templates/index.js');

const urls = { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' };
const nbsp = ' ';
const owner = (template, data, locale = 'ru') => ({ channel: 'email', recipient: 'user:u1', to: 'c@example.com', locale, template, data });

test('every mail text exists in ru, tg and en', () => {
  for (const [key, v] of Object.entries(mailText)) for (const l of ['ru', 'tg', 'en']) assert.ok(v[l], `${key}.${l}`);
});

test('subjects stay within 60 characters with the longest invoice number and server name', () => {
  const long = 'a'.repeat(63);
  for (const locale of ['ru', 'tg', 'en']) {
    const mails = [
      renderMail(owner('invoice-created', { invoice: 'INV-2026-123456', amountDirams: 123456789, orderNumber: 123456, dueAt: new Date(), invoiceId: 'i1' }, locale), urls),
      renderMail(owner('order-paid', { invoice: 'INV-2026-123456', orderNumber: 1234567 }, locale), urls),
      renderMail(owner('service-ready', { serverName: long, ipv4: '185.1.2.3', serviceId: 's1' }, locale), urls),
      renderMail(owner('invoice-overdue', { invoice: 'INV-2026-123456', amountDirams: 123456789, dueAt: new Date(), invoiceId: 'i1' }, locale), urls),
    ];
    for (const m of mails) assert.ok(m.subject.length <= SUBJECT_MAX, `${locale}: "${m.subject}" is ${m.subject.length}`);
  }
});

test('server ready: name, IP and «Открыть доступы» link to the server page; no login or password', () => {
  const m = renderMail(owner('service-ready', { serverName: 'web-01', ipv4: '185.10.20.30', serviceId: 'svc-1' }), urls);
  assert.equal(m.subject, 'Сервер web-01 готов');
  for (const body of [m.html, m.text]) {
    assert.match(body, /185\.10\.20\.30/);
    assert.match(body, /https:\/\/my\.ayon\.tj\/servers\/svc-1/);
    assert.match(body, /Открыть доступы/);
  }
  assert.doesNotMatch(m.text, /root|Логин:|Пароль:/);
});

test('text version has the same text and links as HTML', () => {
  const m = renderMail(owner('invoice-created', { invoice: 'INV-2026-0311', amountDirams: 62415, orderNumber: 3, dueAt: new Date('2026-12-13T07:00:00Z'), invoiceId: 'inv-1' }), urls);
  assert.equal(m.subject, `Счёт INV-2026-0311 на 624,15${nbsp}сомони`);
  for (const s of ['Здравствуйте!', 'Счёт по заказу №3.', 'Оплатите его до 13.12.2026', 'https://my.ayon.tj/invoices/inv-1', 'Открыть счёт', 'https://my.ayon.tj']) {
    assert.ok(m.text.includes(s), `text has ${s}`);
    assert.ok(m.html.includes(s), `html has ${s}`);
  }
});

test('a hostname that looks like a link is plain escaped text, the button goes to AYON', () => {
  const m = renderMail(owner('service-ready', { serverName: '<a href="https://evil.example.com">evil.example.com</a>', ipv4: null, serviceId: 's1' }), urls);
  assert.doesNotMatch(m.html, /<a href="https:\/\/evil/);
  assert.match(m.html, /&lt;a href=&quot;https:\/\/evil\.example\.com&quot;&gt;/);
  const hrefs = [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(hrefs, ['https://my.ayon.tj/servers/s1']);
});

test('tajik client gets the payment email in Tajik', () => {
  const m = renderMail(owner('order-paid', { invoice: 'INV-2026-0311', orderNumber: 3 }, 'tg'), urls);
  assert.match(m.subject, /^Пардохт қабул шуд/);
  assert.match(m.html, /lang="tg"/);
  assert.match(m.text, /Ассалому алейкум!/);
});

test('staff: new provisioning task and overdue texts', () => {
  const now = new Date('2026-12-11T09:00:00Z'); // 14:00 в Душанбе
  const due = new Date('2026-12-11T11:09:00Z'); // 16:09
  const waiting = renderStaff({ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-waiting', data: { planName: 'VPS-2', regionName: 'Душанбе', dueAt: due } }, urls, now);
  assert.equal(waiting, 'Новая выдача: VPS-2, Душанбе, срок до 16:09\nhttps://admin.ayon.tj/provisioning');
  const overdue = renderStaff({ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-overdue', data: { planName: 'VPS-2', regionName: 'Душанбе', dueAt: due } }, urls, now);
  assert.match(overdue, /^Просрочена выдача: VPS-2, Душанбе, срок был 16:09/);
});

test('staff: new invoice and dead letter', () => {
  const inv = renderStaff({ channel: 'staff_chat', recipient: 'staff', template: 'staff-invoice-created', data: { invoice: 'INV-2026-0311', amountDirams: 62415, accountName: 'ООО Тест' } }, urls);
  assert.equal(inv, `Новый счёт INV-2026-0311: 624,15${nbsp}сомони, ООО Тест\nhttps://admin.ayon.tj/payments`);
  const dead = renderStaff({ channel: 'staff_chat', recipient: 'staff', template: 'staff-event-dead', data: { kind: 'invoice-created', error: 'адрес отклонён почтовым сервером', onScreen: true } }, urls);
  assert.equal(dead, 'Не отправлено: invoice-created (Новый счёт) — адрес отклонён почтовым сервером\nhttps://admin.ayon.tj/notifications');
});
