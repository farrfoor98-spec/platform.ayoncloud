// Интеграционные тесты денег на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-manual-billing/specs/billing и specs/ordering.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { and, eq } = require('drizzle-orm');
const { accounts, auditLog, invoices, ledgerEntries, orders, outboxEvents, payments, plans, regions, users } = require('@ayon/db');
const { BillingRepository, OrdersRepository } = require('../dist/index.js');
const { setup } = require('./_db.js');

let db, billing, ordersRepo, planId, staffId;
const sfx = randomBytes(4).toString('hex');
const region = `b-dyu-${sfx}`;
const GW = 'manual_invoice';

before(async () => {
  ({ db } = await setup());
  billing = new BillingRepository(db);
  ordersRepo = new OrdersRepository(db);
  await db.insert(regions).values({ id: region, name: 'Душанбе', lat: '38.5', lon: '68.7', status: 'live' });
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-b-${sfx}`, name: 'Бизнес', specs: { cpu: 2, ramGb: 4, diskGb: 80 }, priceMonthly: 18900 }).returning();
  [{ id: staffId }] = await db.insert(users).values({ email: `acc-${sfx}@example.tj`, fullName: 'Бухгалтер', passwordHash: 'x', role: 'accountant' }).returning();
});
after(async () => { await db.$client.end(); });

const newAccount = async (over = {}) => (await db.insert(accounts).values({ kind: 'company', name: 'ООО Тест', taxId: '123456789', legalAddress: 'Душанбе, Рудаки 1', ...over }).returning())[0].id;
const checkout = (accountId, total = 62415) => db.transaction((tx) => ordersRepo.checkout(tx, {
  accountId, userId: null, total, termsAcceptedAt: new Date(),
  items: [{ planId, regionId: region, periodMonths: 3, config: { hostname: `vps-${randomBytes(2).toString('hex')}`, osTemplateId: 'ubuntu-24.04', addonIds: [] }, price: total, renewPrice: 21900 }],
}));
const pay = (invoiceId, amount, externalId = `PP-${randomBytes(4).toString('hex')}`, confirmedBy = staffId) =>
  db.transaction((tx) => billing.recordPayment(tx, { invoiceId, gateway: GW, externalId, amount, confirmedBy }));
const balanceOf = async (id) => (await db.select().from(accounts).where(eq(accounts.id, id)))[0].balanceCache;
const ledgerSum = async (id) => (await db.select().from(ledgerEntries).where(eq(ledgerEntries.accountId, id))).reduce((s, e) => s + e.amount, 0);
const invoiceRow = async (id) => (await db.select().from(invoices).where(eq(invoices.id, id)))[0];
const orderRow = async (id) => (await db.select().from(orders).where(eq(orders.id, id)))[0];

test('full transfer: invoice paid, order provisioning, order-paid event, audit with document number', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  const res = await pay(r.invoice.id, 62415, `PP-5521-${sfx}`);
  assert.equal(res.alreadyRecorded, false);
  assert.equal(res.settled, true);
  assert.equal((await invoiceRow(r.invoice.id)).status, 'paid');
  assert.equal((await orderRow(r.order.id)).status, 'provisioning');
  assert.equal(await balanceOf(acc), 0);
  const ev = await db.select().from(outboxEvents).where(and(eq(outboxEvents.aggregateId, r.order.id), eq(outboxEvents.kind, 'order-paid')));
  assert.equal(ev.length, 1);
  const [a] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, r.invoice.id), eq(auditLog.action, 'billing.payment.confirmed')));
  assert.equal(a.actorId, staffId);
  assert.equal(a.meta.documentNumber, `PP-5521-${sfx}`);
  assert.equal(a.meta.amount, 62415);
});

test('same payment order twice: accepted, nothing changes, points to the first invoice', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  const ext = `PP-${sfx}-dup`;
  await pay(r.invoice.id, 50000, ext);
  const second = await pay(r.invoice.id, 50000, ext);
  assert.equal(second.alreadyRecorded, true);
  assert.equal(second.invoice.id, r.invoice.id);
  assert.equal(await balanceOf(acc), 50000);
  const rows = await db.select().from(payments).where(eq(payments.externalId, ext));
  assert.equal(rows.length, 1);
  // и по другому, уже оплаченному счёту — тоже «уже зачислен», а не 409
  const other = await checkout(await newAccount(), 100);
  await pay(other.invoice.id, 100);
  const third = await pay(other.invoice.id, 50000, ext);
  assert.equal(third.alreadyRecorded, true);
  assert.equal(third.invoice.id, r.invoice.id);
});

test('partial payment stays on balance; the remainder closes the invoice', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  const first = await pay(r.invoice.id, 50000);
  assert.equal(first.settled, false);
  assert.equal(first.balance, 50000);
  assert.equal((await invoiceRow(r.invoice.id)).status, 'open');
  assert.equal((await orderRow(r.order.id)).status, 'awaiting_payment');
  const second = await pay(r.invoice.id, 12415);
  assert.equal(second.settled, true);
  assert.equal(await balanceOf(acc), 0);
  assert.equal((await orderRow(r.order.id)).status, 'provisioning');
});

test('overpayment: invoice paid, the rest stays on balance', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  await pay(r.invoice.id, 70000);
  assert.equal((await invoiceRow(r.invoice.id)).status, 'paid');
  assert.equal(await balanceOf(acc), 7585);
});

test('checkout pays from balance when it is enough', async () => {
  const acc = await newAccount();
  const first = await checkout(acc);
  await pay(first.invoice.id, 70000 + 62415); // переплата 70 000
  assert.equal(await balanceOf(acc), 70000);
  const r = await checkout(acc);
  assert.equal(r.invoice.paidFromBalance, true);
  assert.equal(r.order.status, 'provisioning');
  assert.equal((await invoiceRow(r.invoice.id)).status, 'paid');
  assert.equal(await balanceOf(acc), 7585);
});

test('checkout with too little balance leaves the invoice open', async () => {
  const acc = await newAccount();
  const first = await checkout(acc, 100);
  await pay(first.invoice.id, 100 + 500);
  const r = await checkout(acc);
  assert.equal(r.invoice.paidFromBalance, false);
  assert.equal(r.order.status, 'awaiting_payment');
  assert.equal(await balanceOf(acc), 500);
});

test('failure in the middle saves nothing; the same payment order can be confirmed again', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  // заказ уже не «ждёт оплаты» — markPaid падает с invalid_transition посреди зачисления
  await db.update(orders).set({ status: 'cancelled' }).where(eq(orders.id, r.order.id));
  const ext = `PP-${sfx}-fail`;
  await assert.rejects(pay(r.invoice.id, 62415, ext), (e) => e.code === 'invalid_transition');
  assert.equal((await db.select().from(payments).where(eq(payments.externalId, ext))).length, 0);
  assert.equal(await balanceOf(acc), 0);
  assert.equal(await ledgerSum(acc), 0);
  assert.equal((await invoiceRow(r.invoice.id)).status, 'open');
  await db.update(orders).set({ status: 'awaiting_payment' }).where(eq(orders.id, r.order.id));
  const res = await pay(r.invoice.id, 62415, ext);
  assert.equal(res.settled, true);
});

test('payment on a paid invoice → invoice_not_open, nothing changes', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  await pay(r.invoice.id, 62415);
  await assert.rejects(pay(r.invoice.id, 1000), (e) => e.code === 'invoice_not_open' && e.status === 409);
  assert.equal(await balanceOf(acc), 0);
});

test('correction is a new adjustment entry; the original stays; balance equals the ledger', async () => {
  const acc = await newAccount();
  const r = await checkout(acc);
  await pay(r.invoice.id, 62415 + 10000); // лишние 100 сомони
  const [orig] = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.accountId, acc), eq(ledgerEntries.reason, 'payment')));
  await db.transaction((tx) => billing.adjust(tx, { accountId: acc, amount: -10000, actorId: staffId, reason: 'лишнее зачисление' }));
  assert.equal(await balanceOf(acc), 0);
  assert.equal(await ledgerSum(acc), 0);
  const [still] = await db.select().from(ledgerEntries).where(eq(ledgerEntries.id, orig.id));
  assert.equal(still.amount, 72415);
  const reasons = (await db.select().from(ledgerEntries).where(eq(ledgerEntries.accountId, acc))).map((e) => e.reason).sort();
  assert.deepEqual(reasons, ['adjustment', 'charge', 'payment']);
  const mism = await billing.findBalanceMismatches();
  assert.ok(!mism.some((m) => m.accountId === acc));
});

test('balance mismatch is found', async () => {
  const acc = await newAccount();
  await db.update(accounts).set({ balanceCache: 123 }).where(eq(accounts.id, acc));
  const mism = await billing.findBalanceMismatches();
  assert.deepEqual(mism.find((m) => m.accountId === acc), { accountId: acc, balanceCache: 123, ledgerSum: 0 });
});

test('invoice keeps the client details at checkout time', async () => {
  const acc = await newAccount({ name: 'ҶДММ Ҳисоб' });
  const r = await checkout(acc);
  await db.update(accounts).set({ legalAddress: 'Худжанд, новый адрес' }).where(eq(accounts.id, acc));
  const inv = await billing.getForAccount(acc, r.invoice.id);
  assert.equal(inv.billTo.name, 'ҶДММ Ҳисоб');
  assert.equal(inv.billTo.legalAddress, 'Душанбе, Рудаки 1');
  assert.equal(inv.lines.length, 1);
  assert.equal(inv.order.number, r.order.number);
});

test('client sees only own invoices; list has balance, newest first', async () => {
  const acc = await newAccount();
  const a = await checkout(acc);
  const b = await checkout(acc);
  await pay(a.invoice.id, 1000);
  const list = await billing.listForAccount(acc);
  assert.equal(list.balance, 1000);
  assert.deepEqual(list.invoices.map((i) => i.id), [b.invoice.id, a.invoice.id]);
  const stranger = await newAccount();
  assert.equal(await billing.getForAccount(stranger, a.invoice.id), null);
});

test('admin lists: search by invoice label, order number and client name; open first; status filter', async () => {
  const name = `Клиент ${sfx}`;
  const acc = await newAccount({ name });
  const paid = await checkout(acc, 100);
  await pay(paid.invoice.id, 100);
  const open = await checkout(acc);
  const label = `INV-2026-${String(open.invoice.number).padStart(4, '0')}`;
  assert.deepEqual((await billing.listForAdmin({ q: label })).items.map((i) => i.id), [open.invoice.id]);
  const byName = await billing.listForAdmin({ q: name });
  assert.deepEqual(byName.items.map((i) => i.id), [open.invoice.id, paid.invoice.id]);
  assert.equal(byName.items[0].account.name, name);
  const orders1 = await billing.listOrdersForAdmin({ q: String(open.order.number) });
  assert.ok(orders1.items.some((o) => o.id === open.order.id && o.invoice.id === open.invoice.id && o.lines[0].planName === 'Бизнес'));
  const prov = await billing.listOrdersForAdmin({ q: name, status: 'provisioning' });
  assert.deepEqual(prov.items.map((o) => o.id), [paid.order.id]);
  // спецсимволы ILIKE экранированы
  assert.equal((await billing.listForAdmin({ q: '%' })).items.length, 0);
});
