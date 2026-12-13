// Интеграционные тесты доменов и DNS-записей на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-domain-ordering/specs/domains, specs/service-provisioning.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { and, eq, inArray } = require('drizzle-orm');
const { accounts, accountMembers, domains, invoices, ledgerEntries, orders, outboxEvents, plans, provisioningTasks, services, users } = require('@ayon/db');
const { OrdersRepository, DomainsRepository, DnsRecordsRepository, NotificationsRepository } = require('../dist/index.js');
const { setup, randomEmail, randomPhone } = require('./_db.js');

const DAY = 86_400_000;
let db, crypto, orders$, repo, dns, planId;
const sfx = () => randomBytes(4).toString('hex');

before(async () => {
  ({ db, crypto } = await setup());
  orders$ = new OrdersRepository(db);
  repo = new DomainsRepository(db, crypto);
  dns = new DnsRecordsRepository(db);
  [{ id: planId }] = await db.insert(plans).values({ kind: 'domain', code: `domain-t-${sfx()}`, name: '.com.tj', specs: { tld: '.com.tj', renewPrice: 9500 }, priceMonthly: 9500 }).returning();
});
after(async () => { await db.$client.end(); });

/** Проверенная компания с владельцем; taxId = null — без ИНН. */
async function company({ taxId = '020012345', balance = 0 } = {}) {
  const [a] = await db.insert(accounts).values({ kind: 'company', name: 'ООО «Памир Трейд»', taxId, legalAddress: 'Душанбе, Рудаки 1', reviewStatus: 'approved', balanceCache: balance }).returning();
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName: 'Алишер Рахимов', passwordHash: 'x', phoneEncrypted: crypto.encrypt(randomPhone()) }).returning();
  await db.insert(accountMembers).values({ accountId: a.id, userId: u.id, role: 'owner' });
  return { accountId: a.id, userId: u.id };
}

async function orderDomains(accountId, names) {
  const sealed = await repo.sealRegistrant(accountId);
  assert.equal(sealed.ok, true);
  const items = names.map((n) => ({ planId, regionId: null, periodMonths: 12, config: { domainName: n, registrant: sealed.sealed }, price: 9500, renewPrice: 9500 }));
  return db.transaction((tx) => orders$.checkout(tx, { accountId, userId: null, items, total: 9500 * names.length, termsAcceptedAt: new Date() }));
}
const pay = (orderId) => db.transaction((tx) => orders$.markPaid(orderId, tx));
const name = () => `pamir-${sfx()}.com.tj`;
const taskOf = async (serviceId, action = 'create') => (await db.select().from(provisioningTasks).where(and(eq(provisioningTasks.serviceId, serviceId), eq(provisioningTasks.action, action))))[0];
const domainOf = async (serviceId) => (await db.select().from(domains).where(eq(domains.serviceId, serviceId)))[0];
const events = (aggregateId, kind) => db.select().from(outboxEvents).where(and(eq(outboxEvents.aggregateId, aggregateId), eq(outboxEvents.kind, kind)));
const balanceOf = async (accountId) => (await db.select().from(accounts).where(eq(accounts.id, accountId)))[0].balanceCache;

/** Активный домен с датой окончания через days дней. */
async function activeDomain({ balance = 0, ...over } = {}, days = 200) {
  const c = await company(over);
  const r = await orderDomains(c.accountId, [name()]);
  const { serviceIds: [serviceId] } = await pay(r.order.id);
  const task = await taskOf(serviceId);
  const d = await domainOf(serviceId);
  await repo.completeTask({ taskId: task.id, outcome: 'registered', expiresAt: new Date(Date.now() + 400 * DAY), actorId: null });
  const exp = new Date(Date.now() + days * DAY);
  await db.update(domains).set({ expiresAt: exp }).where(eq(domains.id, d.id));
  await db.update(services).set({ paidUntil: exp }).where(eq(services.id, serviceId));
  await db.update(accounts).set({ balanceCache: balance }).where(eq(accounts.id, c.accountId));
  return { ...c, serviceId, domainId: d.id, fqdn: d.fqdn, expiresAt: exp };
}

// ---- Registrant data
test('Company without TIN → missing tax_id; with TIN → encrypted contact without plaintext', async () => {
  const bad = await company({ taxId: null });
  assert.deepEqual(await repo.sealRegistrant(bad.accountId), { ok: false, missing: ['tax_id'] });
  const good = await company();
  const r = await repo.sealRegistrant(good.accountId);
  assert.equal(r.ok, true);
  assert.ok(!r.sealed.includes('020012345') && !r.sealed.includes('Рахимов'));
});

// ---- Registration after payment
test('paid order: domain rows with account and encrypted contact, register tasks', async () => {
  const c = await company();
  const [n1, n2] = [name(), name()];
  const r = await orderDomains(c.accountId, [n1, n2]);
  assert.equal(r.invoice.total, 19000);
  const paid = await pay(r.order.id);
  assert.equal(paid.serviceIds.length, 2);
  assert.equal(paid.taskIds.length, 2);
  const rows = await db.select().from(domains).where(inArray(domains.serviceId, paid.serviceIds));
  assert.deepEqual(rows.map((d) => d.fqdn).sort(), [n1, n2].sort());
  assert.ok(rows.every((d) => d.accountId === c.accountId && !d.registrantContactEncrypted.includes('020012345')));
  const list = await repo.listForAccount(c.accountId);
  assert.deepEqual(list.map((d) => d.status), ['registering', 'registering']);
});

test('same name paid by another AYON client → refund to balance, no task, order refunded', async () => {
  const n = name();
  const a = await company();
  await pay((await orderDomains(a.accountId, [n])).order.id);
  const b = await company();
  const r = await orderDomains(b.accountId, [n]);
  const paid = await pay(r.order.id);
  assert.equal(paid.taskIds.length, 0);
  const [svc] = await db.select().from(services).where(eq(services.id, paid.serviceIds[0]));
  assert.equal(svc.status, 'failed');
  assert.equal(await balanceOf(b.accountId), 9500);
  const refunds = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.accountId, b.accountId), eq(ledgerEntries.reason, 'refund')));
  assert.deepEqual(refunds.map((l) => l.amount), [9500]);
  assert.equal((await events(svc.id, 'domain-registration-failed')).length, 1);
  const [o] = await db.select().from(orders).where(eq(orders.id, r.order.id));
  assert.equal(o.status, 'refunded');
});

// ---- Completing a domain task
test('Domain registered; second close → task_already_done; registrant view is audited', async () => {
  const c = await company();
  const r = await orderDomains(c.accountId, [name()]);
  const { serviceIds: [serviceId] } = await pay(r.order.id);
  const task = await taskOf(serviceId);
  const view = await repo.registrantForTask(task.id, c.userId);
  assert.equal(view.contact.taxId, '020012345');
  await assert.rejects(repo.completeTask({ taskId: task.id, outcome: 'registered', expiresAt: new Date(Date.now() - DAY), actorId: null }), { code: 'domain_expiry_invalid' });
  const exp = new Date(Date.now() + 365 * DAY);
  const done = await repo.completeTask({ taskId: task.id, outcome: 'registered', expiresAt: exp, actorId: null });
  assert.equal(done.status, 'active');
  const d = await domainOf(serviceId);
  assert.equal(d.expiresAt.getTime(), exp.getTime());
  assert.equal((await events(d.id, 'dns-changed')).length, 1);
  await assert.rejects(repo.completeTask({ taskId: task.id, outcome: 'registered', expiresAt: exp, actorId: null }), { code: 'task_already_done', status: 409 });
});

test('Two engineers close the same task at once: one wins', async () => {
  const c = await company();
  const { serviceIds: [serviceId] } = await pay((await orderDomains(c.accountId, [name()])).order.id);
  const task = await taskOf(serviceId);
  const exp = new Date(Date.now() + 365 * DAY);
  const results = await Promise.allSettled([1, 2].map(() => repo.completeTask({ taskId: task.id, outcome: 'registered', expiresAt: exp, actorId: null })));
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(results.find((x) => x.status === 'rejected').reason.code, 'task_already_done');
});

test('One of two names taken: 95,00 to balance, order stays provisioning, name freed', async () => {
  const c = await company();
  const [n1, n2] = [name(), name()];
  const r = await orderDomains(c.accountId, [n1, n2]);
  const paid = await pay(r.order.id);
  const svc2 = (await db.select().from(domains).where(eq(domains.fqdn, n2)))[0].serviceId;
  await repo.completeTask({ taskId: (await taskOf(svc2)).id, outcome: 'taken', actorId: null });
  assert.equal(await balanceOf(c.accountId), 9500);
  const [o] = await db.select().from(orders).where(eq(orders.id, r.order.id));
  assert.equal(o.status, 'provisioning');
  assert.equal((await repo.takenNames([n2])).size, 0, 'name is free again');
  const other = paid.serviceIds.find((s) => s !== svc2);
  assert.equal((await taskOf(other)).state, 'queued');
  const list = await repo.listForAccount(c.accountId);
  assert.deepEqual(list.map((d) => d.status).sort(), ['not_registered', 'registering']);
});

// ---- Access
test('another account does not see the domain', async () => {
  const d = await activeDomain();
  const stranger = await company();
  await assert.rejects(repo.getForAccount(stranger.accountId, d.domainId), { status: 404 });
  await assert.rejects(dns.list(stranger.accountId, d.domainId), { status: 404 });
});

// ---- Manual renewal
test('Renewal invoice; second click → same invoice; paid from balance → renew task', async () => {
  const d = await activeDomain({}, 20);
  const first = await repo.requestRenewal(d.accountId, d.domainId);
  assert.equal(first.paidFromBalance, false);
  const again = await repo.requestRenewal(d.accountId, d.domainId);
  assert.equal(again.invoiceId, first.invoiceId);
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, first.invoiceId));
  assert.equal(inv.total, 9500);
  assert.equal(inv.periodEnd.getTime(), d.expiresAt.getTime());
  assert.equal((await repo.getForAccount(d.accountId, d.domainId)).openRenewalInvoiceId, first.invoiceId);

  const rich = await activeDomain({ balance: 30000 }, 20);
  const r = await repo.requestRenewal(rich.accountId, rich.domainId);
  assert.equal(r.paidFromBalance, true);
  assert.equal(await balanceOf(rich.accountId), 20500);
  assert.ok(await taskOf(rich.serviceId, 'renew_domain'));
  const next = new Date(rich.expiresAt.getTime() + 365 * DAY);
  await repo.completeTask({ taskId: (await taskOf(rich.serviceId, 'renew_domain')).id, outcome: 'renewed', expiresAt: next, actorId: null });
  assert.equal((await repo.getForAccount(rich.accountId, rich.domainId)).status, 'active');
});

// ---- Data for emails
test('notifications: domain info has name, date, price and renewal state — no owner data', async () => {
  const notes = new NotificationsRepository(db, crypto);
  const d = await activeDomain({}, 20);
  const before = await notes.domain(d.domainId);
  assert.deepEqual(Object.keys(before).sort(), ['accountId', 'domainId', 'expiresAt', 'fqdn', 'openInvoiceId', 'renewPrice', 'renewalPaid', 'serviceStatus']);
  assert.deepEqual([before.fqdn, before.renewPrice, before.renewalPaid, before.openInvoiceId], [d.fqdn, 9500, false, null]);
  const { invoiceId } = await repo.requestRenewal(d.accountId, d.domainId);
  assert.equal((await notes.domain(d.domainId)).openInvoiceId, invoiceId);
  const rich = await activeDomain({ balance: 30000 }, 20);
  await repo.requestRenewal(rich.accountId, rich.domainId);
  assert.equal((await notes.domain(rich.domainId)).renewalPaid, true);
  const t = await notes.task((await taskOf(rich.serviceId, 'renew_domain')).id);
  assert.deepEqual([t.action, t.serviceKind, t.serviceName], ['renew_domain', 'domain', rich.fqdn]);
});

// ---- Auto-renewal and reminders
test('Enough balance at 14 days: charged once, renew task, domain-renewing; rerun adds nothing', async () => {
  const d = await activeDomain({ balance: 30000 }, 14);
  await repo.processRenewals();
  assert.equal(await balanceOf(d.accountId), 20500);
  assert.ok(await taskOf(d.serviceId, 'renew_domain'));
  assert.equal((await events(d.domainId, 'domain-renewing')).length, 1);
  assert.equal((await events(d.domainId, 'domain-expiring')).length, 0, 'renewed → no reminder');
  await repo.processRenewals();
  assert.equal(await balanceOf(d.accountId), 20500);
  assert.equal((await events(d.domainId, 'domain-renewing')).length, 1);
});

test('Not enough balance: invoice 95,00 and reminder with the invoice', async () => {
  const d = await activeDomain({ balance: 4000 }, 14);
  await repo.processRenewals();
  assert.equal(await balanceOf(d.accountId), 4000);
  const inv = await db.select().from(invoices).where(and(eq(invoices.serviceId, d.serviceId), eq(invoices.kind, 'renewal')));
  assert.equal(inv.length, 1);
  assert.equal(inv[0].status, 'open');
  const [ev] = await events(d.domainId, 'domain-expiring');
  assert.equal(ev.payload.invoiceId, inv[0].id);
  assert.equal(ev.payload.days, 14);
});

test('Auto-renewal off: only a reminder; 30-day reminder goes once', async () => {
  const d = await activeDomain({ balance: 30000 }, 14);
  await repo.setAutoRenew(d.accountId, d.domainId, false, d.userId);
  await repo.processRenewals();
  assert.equal(await balanceOf(d.accountId), 30000);
  assert.equal((await db.select().from(invoices).where(eq(invoices.serviceId, d.serviceId))).length, 0);
  assert.equal((await events(d.domainId, 'domain-expiring')).length, 1);

  const e = await activeDomain({}, 25);
  await repo.processRenewals();
  await repo.processRenewals();
  const evs = await events(e.domainId, 'domain-expiring');
  assert.deepEqual(evs.map((x) => x.payload.days), [30]);
});

// ---- DNS records
test('record added with dns-changed; CNAME on root rejected without event; external NS block records', async () => {
  const d = await activeDomain();
  const before = (await events(d.domainId, 'dns-changed')).length;
  const rec = await dns.add(d.accountId, d.domainId, { type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300 }, d.userId);
  assert.deepEqual({ ...rec, id: undefined }, { id: undefined, type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300, priority: null });
  assert.equal((await events(d.domainId, 'dns-changed')).length, before + 1);
  await assert.rejects(dns.add(d.accountId, d.domainId, { type: 'CNAME', name: '@', value: 'x.example.tj', ttl: 3600 }, d.userId),
    (e) => e.code === 'dns_record_invalid' && e.details.reason === 'cname_root');
  assert.equal((await events(d.domainId, 'dns-changed')).length, before + 1, 'rejected record → no event');
  const zone = await repo.zoneState(d.domainId);
  assert.equal(zone.remove, false);
  assert.deepEqual(zone.records.map((r) => r.value), ['203.0.113.40']);

  await repo.setNameservers(d.accountId, d.domainId, ['ns1.hosting.example', 'ns2.hosting.example'], d.userId);
  assert.ok(await taskOf(d.serviceId, 'set_nameservers'));
  await assert.rejects(dns.list(d.accountId, d.domainId), { code: 'dns_external_ns' });
  assert.equal((await repo.zoneState(d.domainId)).remove, true);
  await assert.rejects(repo.setNameservers(d.accountId, d.domainId, ['ns1.hosting.example'], d.userId), { code: 'dns_nameservers_invalid' });

  await repo.setNameservers(d.accountId, d.domainId, null, d.userId);
  assert.deepEqual((await dns.list(d.accountId, d.domainId)).map((r) => r.name), ['shop'], 'records come back');
});

test('records are not available while registering', async () => {
  const c = await company();
  const { serviceIds: [serviceId] } = await pay((await orderDomains(c.accountId, [name()])).order.id);
  const d = await domainOf(serviceId);
  await assert.rejects(dns.list(c.accountId, d.id), { code: 'dns_not_ready' });
});

// ---- Deleted from registry
test('expired domain marked deleted: terminated, name free, zone removed', async () => {
  const d = await activeDomain({}, -5);
  await assert.rejects(repo.markDeleted((await activeDomain()).domainId, null), { code: 'domain_not_expired' });
  await repo.markDeleted(d.domainId, null);
  const item = await repo.getForAccount(d.accountId, d.domainId);
  assert.equal(item.status, 'deleted');
  assert.equal(item.fqdn, d.fqdn);
  assert.equal((await repo.takenNames([d.fqdn])).size, 0);
  assert.equal((await repo.zoneState(d.domainId)).remove, true);
});
