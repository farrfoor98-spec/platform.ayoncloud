// Интеграционные тесты обращений и вложений на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-support-tickets/specs/support.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { and, eq } = require('drizzle-orm');
const { accounts, accountMembers, outboxEvents, plans, services, ticketAttachments, tickets, users } = require('@ayon/db');
const { TicketsRepository, AttachmentsRepository } = require('../dist/index.js');
const { setup, randomEmail, randomPhone } = require('./_db.js');

const MIN = 60_000;
const DAY = 86_400_000;
let db, crypto, repo, files, planId, engineerId, adminId, accountantId;
const sfx = () => randomBytes(4).toString('hex');

before(async () => {
  ({ db, crypto } = await setup());
  repo = new TicketsRepository(db);
  files = new AttachmentsRepository(db);
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-t-${sfx()}`, name: 'VPS S', specs: {}, priceMonthly: 15000 }).returning();
  engineerId = await staff('engineer', 'Фаррух Назаров');
  adminId = await staff('admin', 'Дилноза Каримова');
  accountantId = await staff('accountant', 'Бухгалтер Тест');
});
after(async () => { await db.$client.end(); });

async function staff(role, fullName) {
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName, passwordHash: 'x', role, phoneEncrypted: crypto.encrypt(randomPhone()) }).returning();
  return u.id;
}
async function client() {
  const [a] = await db.insert(accounts).values({ kind: 'individual', name: `Клиент ${sfx()}`, reviewStatus: 'approved' }).returning();
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName: 'Алишер Рахимов', passwordHash: 'x', phoneEncrypted: crypto.encrypt(randomPhone()) }).returning();
  await db.insert(accountMembers).values({ accountId: a.id, userId: u.id, role: 'owner' });
  return { accountId: a.id, userId: u.id };
}
const service = async (accountId) => (await db.insert(services).values({ accountId, planId, kind: 'vps', name: `srv-${sfx()}`, provider: 'manual' }).returning())[0].id;
const upload = (userId, kind = 'png') => files.create({ userId, storageKey: `tickets/${sfx()}${sfx()}`, fileName: `shot.${kind}`, kind, sizeBytes: 1200 });
const events = (aggregateId, kind) => db.select().from(outboxEvents).where(and(eq(outboxEvents.aggregateId, aggregateId), eq(outboxEvents.kind, kind)));
const row = async (id) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0];
async function newTicket(c, over = {}, now = new Date()) {
  return repo.create({ accountId: c.accountId, userId: c.userId, subject: 'Сервер не отвечает', text: 'С 12:40 сайт выдаёт 502', serviceId: null, attachmentIds: [], ...over }, now);
}

// ---- Create a ticket
test('new ticket: status new, sequential number, waiting since now, ticket-created event, attachment bound', async () => {
  const c = await client();
  const svc = await service(c.accountId);
  const f = await upload(c.userId);
  const a = await newTicket(c, { serviceId: svc, attachmentIds: [f.id] });
  const b = await newTicket(c);
  assert.equal(b.number, a.number + 1);
  const t = await row(a.id);
  assert.equal(t.status, 'new');
  assert.ok(t.waitingSince);
  assert.equal(t.createdBy, c.userId);
  assert.equal((await events(a.id, 'ticket-created')).length, 1);
  const view = await repo.getForClient(c.accountId, a.number);
  assert.equal(view.service.id, svc);
  assert.equal(view.messages[0].attachments[0].id, f.id);
});
test('foreign service → ticket_service_invalid, nothing created', async () => {
  const c = await client();
  const other = await client();
  const svc = await service(other.accountId);
  await assert.rejects(newTicket(c, { serviceId: svc }), { code: 'ticket_service_invalid', status: 422 });
  assert.equal((await repo.listForClient(c.accountId)).length, 0);
});
test('foreign or already bound attachment → attachment_invalid, ticket rolled back', async () => {
  const c = await client();
  const other = await client();
  const foreign = await upload(other.userId);
  await assert.rejects(newTicket(c, { attachmentIds: [foreign.id] }), { code: 'attachment_invalid' });
  const mine = await upload(c.userId);
  await newTicket(c, { attachmentIds: [mine.id] });
  await assert.rejects(newTicket(c, { attachmentIds: [mine.id] }), { code: 'attachment_invalid' });
  assert.equal((await repo.listForClient(c.accountId)).length, 1);
});
test('six attachments → attachment_limit', async () => {
  const c = await client();
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push((await upload(c.userId)).id);
  await assert.rejects(newTicket(c, { attachmentIds: ids }), { code: 'attachment_limit' });
});

// ---- Conversation, notes, access
test('staff reply → waiting_client, wait cleared, ticket-replied; client sees "Фаррух, инженер", note hidden', async () => {
  const c = await client();
  const t = await newTicket(c);
  await repo.staffMessage(t.number, engineerId, 'Проверяем', false, []);
  const noteFile = await upload(engineerId, 'txt');
  await repo.staffMessage(t.number, engineerId, 'Похоже на nginx', true, [noteFile.id]);
  const r = await row(t.id);
  assert.equal(r.status, 'waiting_client');
  assert.equal(r.waitingSince, null);
  assert.ok(r.lastStaffReplyAt);
  const replied = await events(t.id, 'ticket-replied');
  assert.equal(replied.length, 1, 'note sends nothing');
  assert.equal(replied[0].payload.byStaff, true);
  const view = await repo.getForClient(c.accountId, t.number);
  assert.equal(view.messages.length, 2);
  assert.deepEqual(view.messages[1].author, { userId: engineerId, name: 'Фаррух', role: 'engineer' });
  assert.ok(!view.messages.some((m) => m.body.includes('nginx')));
  const staffView = await repo.getForStaff(t.number);
  assert.equal(staffView.messages.length, 3);
  assert.equal(staffView.messages[2].internal, true);
  // файл заметки клиенту не отдаётся, сотруднику — да
  await assert.rejects(files.forClient(c.accountId, c.userId, noteFile.id), { code: 'attachment_not_found', status: 404 });
  assert.equal((await files.forStaff(adminId, noteFile.id)).id, noteFile.id);
});
test('client reply → in_progress, waiting since reply; another account gets 404', async () => {
  const c = await client();
  const t = await newTicket(c);
  await repo.staffMessage(t.number, engineerId, 'Перезагрузите', false, []);
  const now = new Date();
  await repo.clientReply(c.accountId, c.userId, t.number, 'Не помогло', [], now);
  const r = await row(t.id);
  assert.equal(r.status, 'in_progress');
  assert.equal(r.waitingSince.getTime(), now.getTime());
  const other = await client();
  await assert.rejects(repo.getForClient(other.accountId, t.number), { code: 'ticket_not_found', status: 404 });
  await assert.rejects(repo.clientReply(other.accountId, other.userId, t.number, 'x', []), { code: 'ticket_not_found' });
});
test('client attachment visible to the account only', async () => {
  const c = await client();
  const f = await upload(c.userId);
  await newTicket(c, { attachmentIds: [f.id] });
  assert.equal((await files.forClient(c.accountId, c.userId, f.id)).id, f.id);
  const other = await client();
  await assert.rejects(files.forClient(other.accountId, other.userId, f.id), { code: 'attachment_not_found' });
});

// ---- Reopen and auto-close
test('resolved 3 days ago reopens on client reply; 20 days ago → ticket_closed', async () => {
  const c = await client();
  const t = await newTicket(c);
  const now = new Date();
  await repo.staffUpdate(t.number, { status: 'resolved' }, new Date(now.getTime() - 3 * DAY));
  await repo.clientReply(c.accountId, c.userId, t.number, 'Снова 502', [], now);
  assert.equal((await row(t.id)).status, 'in_progress');
  const old = await newTicket(c);
  await repo.staffUpdate(old.number, { status: 'resolved' }, new Date(now.getTime() - 20 * DAY));
  await assert.rejects(repo.clientReply(c.accountId, c.userId, old.number, 'x', [], now), { code: 'ticket_closed', status: 409 });
  assert.equal((await repo.getForClient(c.accountId, old.number, now)).canReply, false);
});
test('auto-close after 7 days in waiting_client sends ticket-auto-closed once', async () => {
  const c = await client();
  const t = await newTicket(c);
  const now = new Date();
  await repo.staffMessage(t.number, engineerId, 'Готово, проверьте', false, [], new Date(now.getTime() - 7 * DAY - MIN));
  const fresh = await newTicket(c);
  await repo.staffMessage(fresh.number, engineerId, 'Ответ', false, [], new Date(now.getTime() - 2 * DAY));
  assert.ok((await repo.autoCloseTickets(now)) >= 1);
  assert.equal((await row(t.id)).status, 'resolved');
  assert.equal((await row(fresh.id)).status, 'waiting_client');
  await repo.autoCloseTickets(now);
  assert.equal((await events(t.id, 'ticket-auto-closed')).length, 1);
});

// ---- Staff queue, overdue, assignment
test('queue: new first, then longest waiting; resolved hidden by default', async () => {
  const c = await client();
  const now = Date.now();
  const waitingLong = await newTicket(c, {}, new Date(now - 50 * MIN));
  await repo.staffMessage(waitingLong.number, engineerId, 'Ответ', false, [], new Date(now - 45 * MIN));
  await repo.clientReply(c.accountId, c.userId, waitingLong.number, 'Ещё', [], new Date(now - 40 * MIN));
  const waitingShort = await newTicket(c, {}, new Date(now - 30 * MIN));
  await repo.staffMessage(waitingShort.number, engineerId, 'Ответ', false, [], new Date(now - 20 * MIN));
  await repo.clientReply(c.accountId, c.userId, waitingShort.number, 'Ещё', [], new Date(now - 10 * MIN));
  const fresh = await newTicket(c, {}, new Date(now - MIN));
  const done = await newTicket(c);
  await repo.staffUpdate(done.number, { status: 'resolved' });
  const q = (await repo.queue('open')).filter((x) => x.account.id === c.accountId).map((x) => x.number);
  assert.deepEqual(q, [fresh.number, waitingLong.number, waitingShort.number]);
  assert.ok((await repo.queue('resolved')).some((x) => x.number === done.number));
});
test('overdue reminder once per wait; new wait after client reply gets a new one', async () => {
  const c = await client();
  const now = Date.now();
  const t = await newTicket(c, {}, new Date(now - 35 * MIN));
  await repo.markOverdueTickets(new Date(now));
  await repo.markOverdueTickets(new Date(now));
  assert.equal((await events(t.id, 'ticket-overdue')).length, 1);
  await repo.staffMessage(t.number, engineerId, 'Ответ', false, [], new Date(now + MIN));
  await repo.clientReply(c.accountId, c.userId, t.number, 'Не помогло', [], new Date(now + 2 * MIN));
  await repo.markOverdueTickets(new Date(now + 33 * MIN));
  assert.equal((await events(t.id, 'ticket-overdue')).length, 2);
});
test('assign engineer or admin; accountant → assignee_invalid; unassign', async () => {
  const c = await client();
  const t = await newTicket(c);
  await repo.staffUpdate(t.number, { assigneeId: engineerId });
  assert.equal((await repo.getForStaff(t.number)).assignee.fullName, 'Фаррух Назаров');
  await assert.rejects(repo.staffUpdate(t.number, { assigneeId: accountantId }), { code: 'assignee_invalid', status: 422 });
  await repo.staffUpdate(t.number, { assigneeId: null });
  assert.equal((await repo.getForStaff(t.number)).assignee, null);
  assert.ok((await repo.assignees()).some((u) => u.id === adminId));
  assert.ok(!(await repo.assignees()).some((u) => u.id === accountantId));
});

// ---- Orphan attachments
test('unbound uploads older than 24 h are purged, bound and fresh stay', async () => {
  const c = await client();
  const old = await upload(c.userId);
  const fresh = await upload(c.userId);
  const bound = await upload(c.userId);
  await newTicket(c, { attachmentIds: [bound.id] });
  await db.update(ticketAttachments).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(ticketAttachments.id, old.id));
  await db.update(ticketAttachments).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(ticketAttachments.id, bound.id));
  const keys = await files.purgeOrphans();
  const left = (await db.select({ id: ticketAttachments.id }).from(ticketAttachments)).map((r) => r.id);
  assert.ok(!left.includes(old.id));
  assert.ok(left.includes(fresh.id) && left.includes(bound.id));
  assert.ok(keys.length >= 1);
});
