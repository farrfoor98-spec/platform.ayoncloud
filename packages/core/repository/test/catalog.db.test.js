// Интеграционные тесты каталога на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-catalog-admin/specs/catalog.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomInt } = require('node:crypto');
const { and, asc, eq } = require('drizzle-orm');
const { accounts, auditLog, orders, orderItems, osTemplates, regions, services } = require('@ayon/db');
const { UsersRepository, CatalogRepository } = require('../dist/index.js');
const { setup, randomEmail } = require('./_db.js');

let db, repo, adminId, accountId;
const sfx = randomBytes(4).toString('hex');
const os = { ubuntu: `ubuntu-${sfx}`, centos: `centos-${sfx}`, panel: `panel-${sfx}` };
const region = `t-dyu-${sfx}`;

before(async () => {
  let crypto;
  ({ db, crypto } = await setup());
  repo = new CatalogRepository(db);
  adminId = await new UsersRepository(db, crypto).createStaff({ fullName: 'Админ', email: randomEmail(), role: 'admin', tempPassword: 'temporary-adm-01', actorId: null });
  await db.insert(regions).values({ id: region, name: 'Душанбе', lat: '38.5', lon: '68.7', status: 'live' });
  await db.insert(osTemplates).values([
    { id: os.ubuntu, name: 'Ubuntu 24.04', group: 'os', isActive: true },
    { id: os.centos, name: 'CentOS 7', group: 'os', isActive: false },
    { id: os.panel, name: 'cPanel', group: 'panel', isActive: true },
  ]);
  [{ id: accountId }] = await db.insert(accounts).values({ kind: 'person', name: 'Клиент' }).returning();
});
after(async () => { await db.$client.end(); });

const vps = (over = {}) => ({
  kind: 'vps', code: `vps-${randomBytes(3).toString('hex')}`, name: 'Бизнес', status: 'on_sale', priceMonthly: 18900,
  provisioner: 'manual', regionIds: [region], specs: { cpu: 2, ramGb: 4, diskGb: 80 }, ...over,
});
// По времени записи: без ORDER BY порядок строк в Postgres не гарантирован.
const audit = (id) => db.select().from(auditLog).where(and(eq(auditLog.entity, 'plan'), eq(auditLog.entityId, id))).orderBy(asc(auditLog.createdAt));
const minePlan = async (id) => (await repo.publicCatalog()).plans.find((p) => p.id === id);

test('new plan gets active os images of group os; audit created', async () => {
  const p = await repo.createPlan(vps(), adminId);
  assert.ok(p.osIds.includes(os.ubuntu));
  assert.ok(!p.osIds.includes(os.centos), 'inactive image is not added');
  assert.ok(!p.osIds.includes(os.panel), 'panel is not an os');
  assert.deepEqual(p.regionIds, [region]);
  assert.equal(p.canDelete, true);
  const a = await audit(p.id);
  assert.deepEqual(a.map((x) => x.action), ['catalog.plan.created']);
});

test('domain zone gets no os and no regions', async () => {
  const p = await repo.createPlan({ kind: 'domain', code: `tj-${sfx}`, name: '.tj', status: 'on_sale', priceMonthly: 15000, provisioner: 'manual', specs: { tld: '.tj', renewPrice: 12000 } }, adminId);
  assert.deepEqual([p.osIds, p.regionIds], [[], []]);
  assert.equal(p.specs.renewPrice, 12000);
});

test('Withdrawn plan is hidden from the public catalog, shown to admin', async () => {
  const p = await repo.createPlan(vps(), adminId);
  assert.ok(await minePlan(p.id));
  await repo.updatePlan(p.id, { ...vps({ code: p.code }), status: 'withdrawn' }, adminId);
  assert.equal(await minePlan(p.id), undefined);
  assert.equal((await repo.planById(p.id)).status, 'withdrawn');
  const a = await audit(p.id);
  assert.equal(a.at(-1).action, 'catalog.plan.status_changed');
  assert.deepEqual(a.at(-1).meta, { before: { status: 'on_sale' }, after: { status: 'withdrawn' } });
});

test('Plan on request stays in the public catalog', async () => {
  const p = await repo.createPlan(vps({ status: 'on_request' }), adminId);
  assert.equal((await minePlan(p.id)).status, 'on_request');
});

test('Price history: audit keeps before/after in dirams', async () => {
  const body = vps();
  const p = await repo.createPlan(body, adminId);
  await repo.updatePlan(p.id, { ...body, priceMonthly: 19900 }, adminId);
  const last = (await audit(p.id)).at(-1);
  assert.equal(last.action, 'catalog.plan.updated');
  assert.equal(last.actorId, adminId);
  assert.deepEqual(last.meta, { before: { priceMonthly: 18900 }, after: { priceMonthly: 19900 } });
});

test('no change writes no audit', async () => {
  const body = vps();
  const p = await repo.createPlan(body, adminId);
  await repo.updatePlan(p.id, body, adminId);
  assert.equal((await audit(p.id)).length, 1);
});

test('plan type cannot be changed', async () => {
  const p = await repo.createPlan(vps(), adminId);
  await assert.rejects(repo.updatePlan(p.id, { ...vps(), kind: 'dedicated', specs: { cpuModel: 'Xeon', ramGb: 64, disks: [{ type: 'nvme', sizeGb: 960 }] } }, adminId),
    { code: 'validation_failed', details: { fields: { kind: 'kind_locked' } } });
});

test('duplicate code → code_taken', async () => {
  const body = vps();
  await repo.createPlan(body, adminId);
  await assert.rejects(repo.createPlan(body, adminId), { code: 'validation_failed', details: { fields: { code: 'code_taken' } } });
});

test('Delete a plan with orders (even cancelled) → plan_in_use, plan kept', async () => {
  const p = await repo.createPlan(vps(), adminId);
  const [o] = await db.insert(orders).values({ number: randomInt(1e6, 2e9), accountId, status: 'cancelled', total: 18900 }).returning();
  await db.insert(orderItems).values({ orderId: o.id, planId: p.id, periodMonths: 1, config: {}, price: 18900 });
  assert.equal((await repo.planById(p.id)).canDelete, false);
  await assert.rejects(repo.deletePlan(p.id, adminId), { code: 'plan_in_use', status: 409, message: 'По тарифу есть заказы или услуги — его можно только снять с продажи' });
  assert.ok(await repo.planById(p.id));
});

test('active services are counted; ended are not', async () => {
  const p = await repo.createPlan(vps(), adminId);
  await db.insert(services).values([
    { accountId, planId: p.id, kind: 'vps', name: 'a', status: 'active', provider: 'manual' },
    { accountId, planId: p.id, kind: 'vps', name: 'b', status: 'terminated', provider: 'manual' },
  ]);
  const got = await repo.planById(p.id);
  assert.deepEqual([got.activeServices, got.canDelete], [1, false]);
});

test('Delete a plan without orders → removed, audited', async () => {
  const p = await repo.createPlan(vps(), adminId);
  await repo.deletePlan(p.id, adminId);
  await assert.rejects(repo.planById(p.id), { code: 'not_found' });
  assert.equal((await audit(p.id)).at(-1).action, 'catalog.plan.deleted');
});

test('Image switched off disappears from the public catalog for every plan', async () => {
  const p = await repo.createPlan(vps(), adminId);
  await repo.setPlanOs(p.id, [os.ubuntu, os.panel], adminId);
  assert.deepEqual((await minePlan(p.id)).osIds.sort(), [os.panel, os.ubuntu].sort());
  await repo.updateOs(os.panel, { name: 'cPanel', group: 'panel', isActive: false }, adminId);
  assert.deepEqual((await minePlan(p.id)).osIds, [os.ubuntu]);
  assert.ok(!(await repo.publicCatalog()).os.some((o) => o.id === os.panel));
  assert.ok((await repo.planById(p.id)).osIds.includes(os.panel), 'link kept for admin');
});

test('discounts: audit per changed period, entityId is months', async () => {
  const before = await repo.listDiscounts();
  const cur12 = before.find((d) => d.months === 12)?.percent ?? 0;
  const next = cur12 === 20 ? 21 : 20;
  await repo.setDiscounts([{ months: 12, percent: next }, { months: 3, percent: before.find((d) => d.months === 3)?.percent ?? 0 }], adminId);
  assert.equal((await repo.listDiscounts()).find((d) => d.months === 12).percent, next);
  const a = await db.select().from(auditLog).where(and(eq(auditLog.entity, 'period_discount'), eq(auditLog.entityId, '12')));
  assert.deepEqual(a.at(-1).meta.after, { percent: next });
  await repo.setDiscounts([{ months: 12, percent: cur12 }], adminId);
});
