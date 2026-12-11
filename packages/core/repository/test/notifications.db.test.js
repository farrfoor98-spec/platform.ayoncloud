// Интеграционные тесты уведомлений на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-notifications/specs/notifications — Send at most once, Failed deliveries are visible,
// Admin retries failed notifications, Staff learn about provisioning work, Overdue invoice reminder.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { eq, and } = require('drizzle-orm');
const { accountMembers, accounts, auditLog, invoices, outboxEvents, plans, provisioningTasks, regions, services, users } = require('@ayon/db');
const { BillingRepository, NotificationsRepository, OutboxRepository, ServicesRepository } = require('../dist/index.js');
const { setup, randomEmail } = require('./_db.js');

let db, repo, outbox, servicesRepo, billing, planId, adminId;
const sfx = randomBytes(4).toString('hex');
const region = `n-dyu-${sfx}`;
const HOUR = 3_600_000;

before(async () => {
  ({ db } = await setup());
  repo = new NotificationsRepository(db);
  outbox = new OutboxRepository(db);
  servicesRepo = new ServicesRepository(db);
  billing = new BillingRepository(db);
  await db.insert(regions).values({ id: region, name: 'Душанбе', lat: '38.5', lon: '68.7', status: 'live' });
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-n-${sfx}`, name: 'VPS-2', specs: { cpu: 2, ramGb: 4, diskGb: 80 }, priceMonthly: 18900 }).returning();
  [{ id: adminId }] = await db.insert(users).values({ email: randomEmail(), fullName: 'Админ', passwordHash: 'x', role: 'admin' }).returning();
});
after(async () => { await db.$client.end(); });

const newAccount = async () => {
  const [acc] = await db.insert(accounts).values({ kind: 'company', name: `ООО Уведомления ${sfx}` }).returning();
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName: 'Владелец', passwordHash: 'x', locale: 'tg' }).returning();
  await db.insert(accountMembers).values({ accountId: acc.id, userId: u.id, role: 'owner' });
  return { accountId: acc.id, userId: u.id };
};
const key = (eventId, recipient = 'staff', channel = 'staff_chat') => ({ eventId, eventKind: 'invoice-created', channel, recipient });
/** Положить событие и взять его в виде, в котором его отдаёт claim (в ayon_test могут лежать старые события того же вида). */
async function claimed(kind, aggregateId = randomUUID()) {
  await db.transaction((tx) => OutboxRepository.enqueue(tx, kind, aggregateId));
  const [row] = await db.update(outboxEvents).set({ attempts: 1 }).where(and(eq(outboxEvents.kind, kind), eq(outboxEvents.aggregateId, aggregateId))).returning();
  return { id: row.id, kind: row.kind, aggregateId: row.aggregateId, payload: row.payload, attempts: row.attempts };
}

test('begin: a sent message is not sent again when the event is processed twice', async () => {
  const eventId = randomUUID();
  assert.equal(await repo.begin(key(eventId)), true);
  await repo.markSent(key(eventId), '42');
  assert.equal(await repo.begin(key(eventId)), false, 'already sent → skip');
  assert.equal(await repo.begin(key(eventId, 'user:1', 'email')), true, 'another recipient is independent');
});

test('begin: a failed message is sent again on retry', async () => {
  const eventId = randomUUID();
  await repo.begin(key(eventId));
  await repo.markFailed(key(eventId), 'Telegram 502');
  assert.equal(await repo.begin(key(eventId)), true);
});

test('8th failure moves the event to dead letter and enqueues exactly one outbox-event-dead', async () => {
  const ev = await claimed('invoice-created');
  await db.update(outboxEvents).set({ attempts: 8 }).where(eq(outboxEvents.id, ev.id));
  await outbox.fail({ ...ev, attempts: 8 }, 'SMTP недоступен');
  const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, ev.id));
  assert.ok(row.deadAt, 'dead');
  const dead = await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'outbox-event-dead'), eq(outboxEvents.aggregateId, ev.id)));
  assert.equal(dead.length, 1);
  assert.deepEqual({ kind: dead[0].payload.kind, eventId: dead[0].payload.eventId }, { kind: 'invoice-created', eventId: ev.id });
  // повторный kill того же события второго outbox-event-dead не ставит
  await outbox.kill(ev, 'ещё раз');
  assert.equal((await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'outbox-event-dead'), eq(outboxEvents.aggregateId, ev.id)))).length, 1);
});

test('earlier failures are retried, not dead', async () => {
  const ev = await claimed('order-paid');
  await outbox.fail(ev, 'таймаут');
  const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, ev.id));
  assert.equal(row.deadAt, null);
  assert.ok(row.availableAt.getTime() > Date.now(), 'retry later');
});

test('a dead outbox-event-dead does not enqueue another one', async () => {
  const ev = await claimed('outbox-event-dead');
  await outbox.kill(ev, 'Telegram 403');
  const more = await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'outbox-event-dead'), eq(outboxEvents.aggregateId, ev.id)));
  assert.equal(more.length, 0);
});

test('failed list shows dead notification events with the account; retry returns the event to the queue with an audit record', async () => {
  const { accountId } = await newAccount();
  const [inv] = await db.insert(invoices).values({ accountId, kind: 'order', total: 62415 }).returning();
  const ev = await claimed('invoice-created', inv.id);
  await outbox.kill(ev, 'SMTP 550 на RCPT TO — адрес или вход отклонён почтовым сервером');
  const item = (await repo.listFailed()).find((f) => f.eventId === ev.id);
  assert.ok(item, 'listed');
  assert.equal(item.accountName, `ООО Уведомления ${sfx}`);
  assert.match(item.error, /550/);
  assert.equal(await repo.retry(ev.id, adminId), true);
  const [row] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, ev.id));
  assert.deepEqual([row.deadAt, row.attempts], [null, 0]);
  const audit = await db.select().from(auditLog).where(and(eq(auditLog.action, 'notification.retry'), eq(auditLog.entityId, ev.id)));
  assert.equal(audit.length, 1);
  assert.equal(await repo.retry(ev.id, adminId), false, 'not dead any more → not found');
});

test('provisioning dead events are not on the notifications screen', async () => {
  const ev = await claimed('provisioning-task-created');
  await outbox.kill(ev, 'proxmox down');
  assert.equal((await repo.listFailed()).some((f) => f.eventId === ev.id), false);
  assert.equal(await repo.retry(ev.id, adminId), false);
});

test('overdue task: one provisioning-task-overdue per task, even on two passes', async () => {
  const { accountId } = await newAccount();
  const [svc] = await db.insert(services).values({ accountId, planId, regionId: region, kind: 'vps', name: `web-${sfx}`, provider: 'manual' }).returning();
  const [late] = await db.insert(provisioningTasks).values({ serviceId: svc.id, action: 'create', state: 'waiting_human', dueAt: new Date(Date.now() - HOUR) }).returning();
  const [done] = await db.insert(provisioningTasks).values({ serviceId: svc.id, action: 'create', state: 'done', dueAt: new Date(Date.now() - HOUR) }).returning();
  const [future] = await db.insert(provisioningTasks).values({ serviceId: svc.id, action: 'create', state: 'waiting_human', dueAt: new Date(Date.now() + HOUR) }).returning();
  await servicesRepo.markOverdueTasks();
  await servicesRepo.markOverdueTasks();
  const count = async (id) => (await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'provisioning-task-overdue'), eq(outboxEvents.aggregateId, id)))).length;
  assert.equal(await count(late.id), 1);
  assert.equal(await count(done.id), 0);
  assert.equal(await count(future.id), 0);
  const info = await repo.task(late.id);
  assert.deepEqual([info.planName, info.regionName, info.serviceName], ['VPS-2', 'Душанбе', `web-${sfx}`]);
});

test('overdue invoice: one invoice-overdue; paid invoice gets none; owners are read with their language', async () => {
  const { accountId, userId } = await newAccount();
  const [open] = await db.insert(invoices).values({ accountId, kind: 'order', total: 62415, dueAt: new Date(Date.now() - HOUR) }).returning();
  const [paid] = await db.insert(invoices).values({ accountId, kind: 'order', total: 100, status: 'paid', dueAt: new Date(Date.now() - HOUR) }).returning();
  await billing.markOverdueInvoices();
  await billing.markOverdueInvoices();
  const count = async (id) => (await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'invoice-overdue'), eq(outboxEvents.aggregateId, id)))).length;
  assert.equal(await count(open.id), 1);
  assert.equal(await count(paid.id), 0);
  const owners = await repo.owners(accountId);
  assert.deepEqual(owners.map((o) => [o.userId, o.locale]), [[userId, 'tg']]);
  const inv = await repo.invoice(open.id);
  assert.deepEqual([inv.total, inv.status, inv.accountId], [62415, 'open', accountId]);
});
