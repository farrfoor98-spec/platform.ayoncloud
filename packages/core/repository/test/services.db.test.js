// Интеграционные тесты услуг и очереди выдачи на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-manual-provisioning/specs/service-provisioning.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { eq } = require('drizzle-orm');
const { accounts, addons, osTemplates, plans, provisioningTasks, regions, serviceCredentials, services } = require('@ayon/db');
const { BillingRepository, OrdersRepository, ServicesRepository } = require('../dist/index.js');
const { setup } = require('./_db.js');

let db, billing, ordersRepo, repo, planId, addonId;
const sfx = randomBytes(4).toString('hex');
const region = `s-dyu-${sfx}`;
const os = `ubuntu-${sfx}`;
const HOUR = 3_600_000;

before(async () => {
  ({ db } = await setup());
  billing = new BillingRepository(db);
  ordersRepo = new OrdersRepository(db);
  repo = new ServicesRepository(db);
  await db.insert(regions).values({ id: region, name: 'Душанбе', lat: '38.5', lon: '68.7', status: 'live' });
  await db.insert(osTemplates).values({ id: os, name: 'Ubuntu 24.04', group: 'os' });
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-s-${sfx}`, name: 'Бизнес', specs: { cpu: 2, ramGb: 4, diskGb: 80 }, priceMonthly: 18900 }).returning();
  [{ id: addonId }] = await db.insert(addons).values({ code: `extra-ip-${sfx}`, name: 'Дополнительный IPv4', priceMonthly: 3000 }).returning();
});
after(async () => { await db.$client.end(); });

const newAccount = async (name = 'ООО Тест') => (await db.insert(accounts).values({ kind: 'company', name, taxId: '123456789', legalAddress: 'Душанбе' }).returning())[0].id;
const hostname = () => `vps-${randomBytes(3).toString('hex')}`;
/** Оформить и сразу оплатить заказ; вернуть id услуги и задачи. */
async function paidService(accountId, name = hostname()) {
  const r = await db.transaction((tx) => ordersRepo.checkout(tx, {
    accountId, userId: null, total: 1000, termsAcceptedAt: new Date(),
    items: [{ planId, regionId: region, periodMonths: 3, config: { hostname: name, osTemplateId: os, addonIds: [addonId] }, price: 1000, renewPrice: 21900 }],
  }));
  await db.transaction((tx) => billing.recordPayment(tx, { invoiceId: r.invoice.id, gateway: 'manual_invoice', externalId: `PP-${randomBytes(4).toString('hex')}`, amount: 1000 }));
  const [svc] = await db.select().from(services).where(eq(services.name, name));
  const [task] = await db.select().from(provisioningTasks).where(eq(provisioningTasks.serviceId, svc.id));
  return { svc, task, order: r.order };
}

test('task due date is 2 hours from payment, set by the payment itself', async () => {
  const before = Date.now();
  const { task } = await paidService(await newAccount());
  assert.ok(task.dueAt, 'due_at set at payment');
  const delta = task.dueAt.getTime() - before;
  assert.ok(delta >= 2 * HOUR - 1000 && delta <= 2 * HOUR + 60_000, `due ~2h after payment, got ${delta}`);
});

test('queue: sorted by due date, carries everything needed to build the server', async () => {
  const acc = await newAccount(`ООО Очередь ${sfx}`);
  const late = await paidService(acc);
  const early = await paidService(acc);
  await db.update(provisioningTasks).set({ dueAt: new Date(Date.now() - HOUR) }).where(eq(provisioningTasks.id, early.task.id));
  const queue = await repo.listQueue();
  const iEarly = queue.findIndex((t) => t.id === early.task.id);
  const iLate = queue.findIndex((t) => t.id === late.task.id);
  assert.ok(iEarly >= 0 && iLate > iEarly, 'overdue task is above the later one');
  const t = queue[iLate];
  assert.equal(t.account.name, `ООО Очередь ${sfx}`);
  assert.equal(t.order.number, late.order.number);
  assert.equal(t.order.periodMonths, 3);
  assert.equal(t.plan.name, 'Бизнес');
  assert.deepEqual(t.plan.specs, { cpu: 2, ramGb: 4, diskGb: 80 });
  assert.equal(t.region.name, 'Душанбе');
  assert.equal(t.osName, 'Ubuntu 24.04');
  assert.deepEqual(t.addons, ['Дополнительный IPv4']);
  assert.equal(t.service.name, late.svc.name);
});

test('done tasks leave the queue', async () => {
  const { task } = await paidService(await newAccount());
  await db.update(provisioningTasks).set({ state: 'done' }).where(eq(provisioningTasks.id, task.id));
  assert.equal((await repo.listQueue()).some((t) => t.id === task.id), false);
});

test('client list: own services with order progress; another account sees nothing', async () => {
  const acc = await newAccount();
  const { svc, task, order } = await paidService(acc);
  const list = await repo.listForAccount(acc);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, svc.id);
  assert.equal(list[0].status, 'pending');
  assert.equal(list[0].progress.orderNumber, order.number);
  assert.ok(list[0].progress.paidAt);
  assert.equal(list[0].progress.dueAt.getTime(), task.dueAt.getTime());
  assert.equal((await repo.listForAccount(await newAccount())).length, 0);
});

test('service of another account is 404, as if it does not exist', async () => {
  const { svc } = await paidService(await newAccount());
  await assert.rejects(repo.getForAccount(await newAccount(), svc.id), (e) => e.code === 'service_not_found' && e.status === 404);
});

test('service detail: OS, add-ons, login and port, never the password', async () => {
  const acc = await newAccount();
  const { svc } = await paidService(acc);
  await db.update(services).set({ status: 'active', ipv4: '203.0.113.24' }).where(eq(services.id, svc.id));
  await db.insert(serviceCredentials).values({ serviceId: svc.id, username: 'root', sshPort: 22, passwordEncrypted: 'ENCRYPTED' });
  const d = await repo.getForAccount(acc, svc.id);
  assert.equal(d.osName, 'Ubuntu 24.04');
  assert.deepEqual(d.addons, ['Дополнительный IPv4']);
  assert.deepEqual(d.access, { username: 'root', sshPort: 22 });
  assert.equal(d.progress, null, 'active service has no progress');
  assert.equal(JSON.stringify(d).includes('ENCRYPTED'), false);
});
