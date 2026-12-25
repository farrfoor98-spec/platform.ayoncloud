// openspec/changes/add-notifications/specs/notifications: Send at most once, Retry on temporary failures, Failed deliveries are visible.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChannelError } = require('@ayon/domain');
const { dispatchEvent } = require('../dist/dispatch/dispatch.loop.js');
const { checkOverdue } = require('../dist/dispatch/overdue.loop.js');

const inv = { invoiceId: 'inv-1', number: 311, createdAt: new Date('2026-12-10T10:00:00Z'), total: 62415, dueAt: null, status: 'open', accountId: 'a1', accountName: 'ООО Тест', orderNumber: 3 };
const data = { owners: async () => [{ userId: 'u1', email: 'owner@example.com', locale: 'ru' }], invoice: async () => inv };
const urls = { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' };

/** Журнал в памяти с той же логикой, что notification_log: уже `sent` — пропустить. */
function memoryLog() {
  const rows = new Map();
  const k = (key) => `${key.eventId}|${key.channel}|${key.recipient}`;
  return {
    rows,
    async begin(key) { if (!rows.has(k(key))) rows.set(k(key), 'sending'); return rows.get(k(key)) !== 'sent'; },
    async markSent(key) { rows.set(k(key), 'sent'); },
    async markFailed(key) { rows.set(k(key), 'failed'); },
  };
}
const gateway = (fail) => { const sent = []; return { sent, id: 'stub', async send(m) { if (fail?.()) throw fail(); sent.push(m); return { messageId: String(sent.length) }; } }; };
const ev = { id: 'e1', kind: 'invoice-created', aggregateId: 'inv-1', payload: {} };

test('all messages sent → event done', async () => {
  const mail = gateway(); const staffChat = gateway();
  const r = await dispatchEvent(ev, { log: memoryLog(), data, mail, staffChat, urls });
  assert.deepEqual(r, { outcome: 'done', sent: 2, skipped: 0 });
  assert.equal(mail.sent.length, 1);
  assert.equal(mail.sent[0].to, 'owner@example.com');
  assert.equal(staffChat.sent.length, 1);
});

test('reprocessing after a crash does not send the email again', async () => {
  const log = memoryLog(); const mail = gateway(); const staffChat = gateway();
  await dispatchEvent(ev, { log, data, mail, staffChat, urls });
  const r = await dispatchEvent(ev, { log, data, mail, staffChat, urls });
  assert.deepEqual(r, { outcome: 'done', sent: 0, skipped: 2 });
  assert.equal(mail.sent.length, 1);
});

test('email sent, Telegram down → retry sends only the Telegram message', async () => {
  const log = memoryLog(); const mail = gateway();
  let telegramDown = true;
  const staffChat = gateway(() => telegramDown && new ChannelError('Telegram 502: Bad Gateway', false));
  const first = await dispatchEvent(ev, { log, data, mail, staffChat, urls });
  assert.equal(first.outcome, 'retry');
  assert.match(first.error, /staff_chat: Telegram 502/);
  telegramDown = false;
  const second = await dispatchEvent(ev, { log, data, mail, staffChat, urls });
  assert.deepEqual(second, { outcome: 'done', sent: 1, skipped: 1 });
  assert.equal(mail.sent.length, 1, 'the client gets one email');
  assert.equal(staffChat.sent.length, 1);
});

test('only permanent failures → dead letter, no retries', async () => {
  const mail = gateway(() => new ChannelError('SMTP 550 на RCPT TO — адрес или вход отклонён почтовым сервером', true));
  const staffChat = gateway(() => new ChannelError('Telegram 403: Forbidden', true));
  const r = await dispatchEvent(ev, { log: memoryLog(), data, mail, staffChat, urls });
  assert.equal(r.outcome, 'dead');
  assert.match(r.error, /550/);
});

test('mixed permanent and temporary failures → retry', async () => {
  const mail = gateway(() => new ChannelError('SMTP 550', true));
  const staffChat = gateway(() => new ChannelError('Telegram 429', false));
  assert.equal((await dispatchEvent(ev, { log: memoryLog(), data, mail, staffChat, urls })).outcome, 'retry');
});

test('an unknown error (e.g. bug) is temporary', async () => {
  const mail = gateway(() => new Error('boom'));
  const r = await dispatchEvent(ev, { log: memoryLog(), data, mail, staffChat: gateway(), urls });
  assert.equal(r.outcome, 'retry');
});

test('event without a handler is done without messages', async () => {
  const mail = gateway();
  const r = await dispatchEvent({ ...ev, kind: 'provisioning-task-created' }, { log: memoryLog(), data, mail, staffChat: gateway(), urls });
  assert.deepEqual(r, { outcome: 'done', sent: 0, skipped: 0 });
});

test('overdue check asks all repositories with the same time and deletes orphan files', async () => {
  const seen = [];
  const deleted = [];
  const now = new Date('2026-12-11T12:00:00Z');
  const r = await checkOverdue({
    services: { markOverdueTasks: async (t) => { seen.push(t); return 1; } },
    billing: { markOverdueInvoices: async (t) => { seen.push(t); return 0; } },
    tickets: { markOverdueTickets: async (t) => { seen.push(t); return 2; }, autoCloseTickets: async (t) => { seen.push(t); return 1; } },
    attachments: { purgeOrphans: async (t) => { seen.push(t); return ['tickets/a', 'tickets/b']; } },
    documents: { purgeOrphans: async (t) => { seen.push(t); return ['identity/c']; } },
    storage: { delete: async (k) => { deleted.push(k); if (k === 'tickets/b') throw new Error('gone'); } },
  }, now);
  assert.deepEqual(r, { tasks: 1, invoices: 0, tickets: 2, autoClosed: 1, orphans: 2, documents: 1 });
  assert.deepEqual(seen, [now, now, now, now, now, now]);
  assert.deepEqual(deleted, ['tickets/a', 'tickets/b', 'identity/c']);
});
