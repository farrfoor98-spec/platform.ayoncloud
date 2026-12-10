// Интеграционные тесты заказов на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-vps-ordering/specs/ordering.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { eq, inArray } = require('drizzle-orm');
const { accounts, invoices, orders, orderItems, outboxEvents, plans, provisioningTasks, regions, services } = require('@ayon/db');
const { OrdersRepository } = require('../dist/index.js');
const { setup } = require('./_db.js');

let db, repo, accountId, planId;
const sfx = randomBytes(4).toString('hex');
const region = `o-dyu-${sfx}`;

before(async () => {
  ({ db } = await setup());
  repo = new OrdersRepository(db);
  await db.insert(regions).values({ id: region, name: 'Душанбе', lat: '38.5', lon: '68.7', status: 'live' });
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-o-${sfx}`, name: 'Бизнес', specs: { cpu: 2, ramGb: 4, diskGb: 80 }, priceMonthly: 18900 }).returning();
  [{ id: accountId }] = await db.insert(accounts).values({ kind: 'person', name: 'Клиент' }).returning();
});
after(async () => { await db.$client.end(); });

const item = (hostname = `vps-${randomBytes(2).toString('hex')}`, over = {}) => ({
  planId, regionId: region, periodMonths: 3, config: { hostname, osTemplateId: 'ubuntu-24.04', addonIds: [] }, price: 62415, renewPrice: 21900, ...over,
});
const checkout = (items = [item()], total = 62415) => db.transaction((tx) => repo.checkout(tx, { accountId, userId: null, items, total, termsAcceptedAt: new Date() }));

test('checkout: order awaiting payment, items with prices, invoice due in 3 days, invoice-created event', async () => {
  const r = await checkout();
  assert.equal(r.order.status, 'awaiting_payment');
  assert.equal(r.invoice.total, 62415);
  assert.equal(r.invoice.dueAt.getTime() - r.invoice.createdAt.getTime(), 3 * 24 * 3600 * 1000);
  const [o] = await db.select().from(orders).where(eq(orders.id, r.order.id));
  assert.ok(o.termsAcceptedAt);
  const [it] = await db.select().from(orderItems).where(eq(orderItems.orderId, r.order.id));
  assert.equal(it.price, 62415);
  assert.equal(it.renewPrice, 21900);
  const ev = await db.select().from(outboxEvents).where(eq(outboxEvents.aggregateId, r.invoice.id));
  assert.deepEqual(ev.map((e) => e.kind), ['invoice-created']);
});

test('checkout is all or nothing', async () => {
  const before = (await db.select().from(orders).where(eq(orders.accountId, accountId))).length;
  // вторая позиция ссылается на несуществующий тариф — сбой после записи заказа и первой позиции
  await assert.rejects(checkout([item(), item('bad', { planId: randomUUID() })]));
  const afterRows = await db.select().from(orders).where(eq(orders.accountId, accountId));
  assert.equal(afterRows.length, before);
});

test('two checkouts at once get different numbers', async () => {
  const [a, b] = await Promise.all([checkout(), checkout()]);
  assert.notEqual(a.invoice.number, b.invoice.number);
  assert.notEqual(a.order.number, b.order.number);
});

test('markPaid on two VPS: two pending services, two create tasks, order provisioning', async () => {
  const r = await checkout([item('vps-one'), item('vps-two')], 124830);
  const paid = await db.transaction((tx) => repo.markPaid(r.order.id, tx));
  assert.equal(paid.serviceIds.length, 2);
  const svcs = await db.select().from(services).where(inArray(services.id, paid.serviceIds));
  assert.deepEqual(svcs.map((s) => s.status), ['pending', 'pending']);
  assert.deepEqual(svcs.map((s) => s.name).sort(), ['vps-one', 'vps-two']);
  assert.ok(svcs.every((s) => s.renewPrice === 21900 && s.provider === 'manual' && s.kind === 'vps'));
  const tasks = await db.select().from(provisioningTasks).where(inArray(provisioningTasks.serviceId, paid.serviceIds));
  assert.deepEqual(tasks.map((t) => t.action), ['create', 'create']);
  const ev = await db.select().from(outboxEvents).where(inArray(outboxEvents.aggregateId, paid.taskIds));
  assert.deepEqual(ev.map((e) => e.kind), ['provisioning-task-created', 'provisioning-task-created']);
  const [o] = await db.select().from(orders).where(eq(orders.id, r.order.id));
  assert.equal(o.status, 'provisioning');
  assert.ok(o.paidAt);
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, r.order.id));
  assert.ok(items.every((i) => paid.serviceIds.includes(i.serviceId)));
});

test('repeated markPaid → invalid_transition, nothing created', async () => {
  const r = await checkout();
  await db.transaction((tx) => repo.markPaid(r.order.id, tx));
  const count = (await db.select().from(services).where(eq(services.accountId, accountId))).length;
  await assert.rejects(db.transaction((tx) => repo.markPaid(r.order.id, tx)), (e) => e.code === 'invalid_transition');
  assert.equal((await db.select().from(services).where(eq(services.accountId, accountId))).length, count);
});

test('failure during payment processing saves nothing', async () => {
  const r = await checkout([item('a-one'), item('a-two')], 124830);
  await assert.rejects(db.transaction(async (tx) => {
    await repo.markPaid(r.order.id, tx);
    throw new Error('сбой биллинга после markPaid');
  }));
  const [o] = await db.select().from(orders).where(eq(orders.id, r.order.id));
  assert.equal(o.status, 'awaiting_payment');
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, r.order.id));
  assert.ok(items.every((i) => i.serviceId === null));
  const [inv] = await db.select().from(invoices).where(eq(invoices.orderId, r.order.id));
  assert.equal(inv.status, 'open');
});

test('context: plan links, discount and missing records', async () => {
  const c = await repo.context({ planId, periodMonths: 3, addonIds: [randomUUID()], regionId: region, osTemplateId: 'nope' });
  assert.equal(c.plan.status, 'on_sale');
  assert.equal(c.region.status, 'live');
  assert.equal(c.os, null);
  assert.deepEqual(c.addons, []);
  assert.equal(typeof c.discountPercent, 'number');
  assert.equal((await repo.context({ planId: randomUUID(), periodMonths: 1, addonIds: [] })).plan, null);
});
