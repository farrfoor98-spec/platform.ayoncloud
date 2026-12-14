// openspec/changes/add-notifications/specs/notifications: Event to message mapping, Staff learn about provisioning work,
// Overdue invoice reminder, No secrets in messages. Обработчики без сети и базы — на подменённом чтении.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HANDLERS } = require('../dist/handlers/index.js');

const owners = [{ userId: 'u1', email: 'owner@example.com', locale: 'tg' }];
const inv = { invoiceId: 'inv-1', number: 311, createdAt: new Date('2026-12-10T10:00:00Z'), total: 62415, dueAt: new Date('2026-12-13T10:00:00Z'), status: 'open', accountId: 'a1', accountName: 'ООО Тест', orderNumber: 3 };
const deps = (over = {}) => ({
  owners: async () => owners,
  invoice: async () => inv,
  order: async () => ({ orderId: 'o1', number: 3, accountId: 'a1' }),
  service: async () => ({ serviceId: 's1', name: 'web-01', ipv4: '185.10.20.30', accountId: 'a1' }),
  task: async () => ({ taskId: 't1', state: 'waiting_human', dueAt: new Date(), serviceName: 'web-01', planName: 'VPS-2', regionName: 'Душанбе' }),
  ...over,
});
const ev = (kind, aggregateId = 'x', payload = {}) => ({ id: 'e1', kind, aggregateId, payload });
const SECRET = /password|пароль|login|phone|телефон|bank|реквизит|\+992/i;
const assertNoSecrets = (msgs) => { for (const m of msgs) assert.doesNotMatch(JSON.stringify(m.data), SECRET); };

test('invoice-created: email to the owner in their language and a message to staff', async () => {
  const msgs = await HANDLERS['invoice-created'](ev('invoice-created', 'inv-1'), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.template]), [['email', 'user:u1', 'invoice-created'], ['staff_chat', 'staff', 'staff-invoice-created']]);
  assert.equal(msgs[0].locale, 'tg');
  assert.equal(msgs[0].data.invoice, 'INV-2026-0311');
  assertNoSecrets(msgs);
});

test('order-paid: email «Оплата получена» to the owner', async () => {
  const msgs = await HANDLERS['order-paid'](ev('order-paid', 'o1', { orderId: 'o1', invoiceId: 'inv-1' }), deps());
  assert.deepEqual(msgs.map((m) => [m.channel, m.template, m.data.orderNumber]), [['email', 'order-paid', 3]]);
});

test('service-provisioned: name and IP only — no credentials in the data', async () => {
  const msgs = await HANDLERS['service-provisioned'](ev('service-provisioned', 's1'), deps());
  assert.deepEqual(msgs[0].data, { serverName: 'web-01', ipv4: '185.10.20.30', serviceId: 's1' });
  assertNoSecrets(msgs);
});

test('invoice-overdue: reminder for an open invoice, nothing for a paid one', async () => {
  assert.equal((await HANDLERS['invoice-overdue'](ev('invoice-overdue', 'inv-1'), deps())).length, 1);
  assert.equal((await HANDLERS['invoice-overdue'](ev('invoice-overdue', 'inv-1'), deps({ invoice: async () => ({ ...inv, status: 'paid' }) }))).length, 0);
});

test('provisioning task waiting / overdue → staff; finished task → nothing', async () => {
  const w = await HANDLERS['provisioning-task-waiting'](ev('provisioning-task-waiting', 't1'), deps());
  assert.deepEqual(w.map((m) => [m.channel, m.template, m.data.planName, m.data.regionName]), [['staff_chat', 'staff-task-waiting', 'VPS-2', 'Душанбе']]);
  const o = await HANDLERS['provisioning-task-overdue'](ev('provisioning-task-overdue', 't1'), deps());
  assert.equal(o[0].template, 'staff-task-overdue');
  const done = deps({ task: async () => ({ taskId: 't1', state: 'done', dueAt: null, serviceName: 'x', planName: 'x', regionName: null }) });
  assert.equal((await HANDLERS['provisioning-task-overdue'](ev('provisioning-task-overdue', 't1'), done)).length, 0);
});

test('outbox-event-dead → staff with kind and reason', async () => {
  const msgs = await HANDLERS['outbox-event-dead'](ev('outbox-event-dead', 'e0', { eventId: 'e0', kind: 'invoice-created', error: 'SMTP 550' }), deps());
  assert.deepEqual(msgs[0].data, { kind: 'invoice-created', error: 'SMTP 550', onScreen: true });
});

test('region-status-changed gives no messages', async () => {
  assert.deepEqual(await HANDLERS['region-status-changed'](ev('region-status-changed'), deps()), []);
});

test('missing data (deleted invoice) gives no messages instead of an error', async () => {
  assert.deepEqual(await HANDLERS['invoice-created'](ev('invoice-created'), deps({ invoice: async () => null })), []);
});

// change add-2fa: сброс второго фактора администратором — одно письмо самому пользователю, без причины.
test('two-factor-reset → one email «Двухфакторная защита отключена администратором»', async () => {
  const { renderMail } = require('../dist/templates/index.js');
  const user = { userId: 'u7', email: 'alisher@example.com', locale: 'ru' };
  const msgs = await HANDLERS['two-factor-reset']({ id: 'e1', kind: 'two-factor-reset', aggregateId: 'u7', payload: { userId: 'u7' } }, { user: async () => user });
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.to, m.template]), [['email', 'user:u7', 'alisher@example.com', 'two-factor-reset']]);
  const mail = renderMail(msgs[0], { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' });
  assert.equal(mail.subject, 'Двухфакторная защита отключена администратором');
  assert.match(mail.html, /https:\/\/my\.ayon\.tj\/profile/);
  for (const locale of ['tg', 'en']) assert.ok(renderMail({ ...msgs[0], locale }, { app: 'https://my.ayon.tj', admin: '' }).subject.length > 10);
  assert.deepEqual(await HANDLERS['two-factor-reset']({ id: 'e2', kind: 'two-factor-reset', aggregateId: 'x', payload: {} }, { user: async () => null }), []);
});
