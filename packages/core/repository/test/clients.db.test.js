// Интеграционные тесты «Клиентов» на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-admin-clients/specs/admin-clients.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomInt } = require('node:crypto');
const { and, eq } = require('drizzle-orm');
const { accounts, accountMembers, auditLog, domains, invoices, ledgerEntries, plans, services, tickets, users } = require('@ayon/db');
const { ClientsRepository } = require('../dist/index.js');
const { setup, randomEmail, randomPhone } = require('./_db.js');

const DAY = 86_400_000;
let db, crypto, repo, planId, engineer, accountant, admin, moderator;
const sfx = () => randomBytes(4).toString('hex');

before(async () => {
  ({ db, crypto } = await setup());
  repo = new ClientsRepository(db, crypto);
  [{ id: planId }] = await db.insert(plans).values({ kind: 'vps', code: `vps-c-${sfx()}`, name: 'VPS S', specs: {}, priceMonthly: 15000 }).returning();
  engineer = { id: await user('engineer', 'Фаррух Назаров'), role: 'engineer' };
  accountant = { id: await user('accountant', 'Мадина Юсупова'), role: 'accountant' };
  admin = { id: await user('admin', 'Дилноза Каримова'), role: 'admin' };
  moderator = { id: await user('moderator', 'Модератор Тест'), role: 'moderator' };
});
after(async () => { await db.$client.end(); });

async function user(role, fullName, phone = randomPhone()) {
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName, passwordHash: 'x', role, phoneEncrypted: crypto.encrypt(phone), phoneHash: crypto.blindIndex(phone) }).returning();
  return u.id;
}
async function account(kind, name, over = {}) {
  const [a] = await db.insert(accounts).values({ kind, name, reviewStatus: 'approved', ...over }).returning();
  return a.id;
}
const member = (accountId, userId, role = 'owner') => db.insert(accountMembers).values({ accountId, userId, role });
const service = async (accountId, kind = 'vps', status = 'active') => (await db.insert(services).values({ accountId, planId, kind, name: `srv-${sfx()}`, provider: 'manual', status }).returning())[0].id;
const invoice = async (accountId, total, status = 'open') => (await db.insert(invoices).values({ accountId, kind: 'order', status, total }).returning())[0].id;
const taxId = () => String(randomInt(100_000_000, 999_999_999));

/** «Алишер Рахимов» с аккаунтом частного лица и компанией «ООО «Памир Трейд» <sfx>». */
async function alisher() {
  const phone = randomPhone();
  const tag = sfx();
  const userId = await user('client', `Алишер Рахимов ${tag}`, phone);
  const personId = await account('person', `Алишер Рахимов ${tag}`);
  const tin = taxId();
  const companyId = await account('company', `ООО «Памир Трейд» ${tag}`, { taxId: tin, bankDetailsEncrypted: crypto.encrypt(JSON.stringify({ bankName: 'Амонатбонк', bic: '350101626', account: '20202972100000000001', corrAccount: null })) });
  await member(personId, userId);
  await member(companyId, userId);
  return { phone, tag, userId, personId, companyId, tin };
}

// ---- Client search
test('search by phone in any spelling finds both accounts of the member', async () => {
  const a = await alisher();
  const spaced = `${a.phone.slice(4, 6)} ${a.phone.slice(6, 9)} ${a.phone.slice(9, 11)} ${a.phone.slice(11)}`;
  for (const q of [spaced, a.phone, `+992 ${spaced}`]) {
    const ids = (await repo.search(q)).map((r) => r.id).sort();
    assert.deepEqual(ids, [a.personId, a.companyId].sort(), q);
  }
});

test('search by tax id, exact email and part of the company name', async () => {
  const a = await alisher();
  assert.deepEqual((await repo.search(a.tin)).map((r) => r.id), [a.companyId]);
  const [{ email }] = await db.select({ email: users.email }).from(users).where(eq(users.id, a.userId));
  assert.equal((await repo.search(email.toUpperCase())).length, 2);
  assert.deepEqual((await repo.search(`памир трейд» ${a.tag}`)).map((r) => r.id), [a.companyId]);
  assert.equal((await repo.search(`рахимов ${a.tag}`)).length, 2, 'name of a member finds both accounts');
});

test('nothing found and at most 50 results; LIKE wildcards are literal', async () => {
  assert.deepEqual(await repo.search(`нет-такого-${sfx()}`), []);
  assert.ok((await repo.search('')).length <= 50);
  assert.deepEqual(await repo.search('%%%'), []);
});

// ---- Client list columns
test('list columns: services without terminated, paid for the year minus refunds, open invoices as debt, restricted flag', async () => {
  const a = await alisher();
  await service(a.companyId); await service(a.companyId, 'domain'); await service(a.companyId, 'vps', 'terminated');
  await invoice(a.companyId, 63_400);
  await invoice(a.companyId, 10_000, 'paid');
  await db.insert(ledgerEntries).values([
    { accountId: a.companyId, amount: 120_000, reason: 'payment' },
    { accountId: a.companyId, amount: -20_000, reason: 'refund' },
    { accountId: a.companyId, amount: -50_000, reason: 'charge' },
    { accountId: a.companyId, amount: 99_000, reason: 'payment', createdAt: new Date(Date.now() - 400 * DAY) },
  ]);
  await repo.restrict(a.companyId, 'Долг 634 сомони', admin.id);
  const [row] = await repo.search(a.tin);
  assert.equal(row.services, 2);
  assert.equal(row.paidYear, 100_000);
  assert.equal(row.debt, 63_400);
  assert.equal(row.restricted, true);
});

// ---- Client card + phone visibility
test('card: members with masked phone for every role, services, invoices, tickets; bank flag only for accountant and admin', async () => {
  const a = await alisher();
  await service(a.companyId); await service(a.companyId); await service(a.companyId, 'domain'); await service(a.companyId, 'domain');
  await invoice(a.companyId, 63_400);
  const [t] = await db.insert(tickets).values({ accountId: a.companyId, subject: 'Сайт выдаёт 502', createdBy: a.userId }).returning();
  for (const actor of [engineer, moderator, accountant, admin]) {
    const card = await repo.card(a.companyId, actor);
    const m = card.members[0];
    assert.match(m.phoneMasked, /^\+992 \d\d \*\*\* \*\* \d\d$/);
    assert.ok(!JSON.stringify(card).includes(a.phone.slice(6, 11)), `${actor.role}: full phone must not leak`);
    assert.equal(card.hasBankDetails, actor.role === 'accountant' || actor.role === 'admin' ? true : null);
    assert.equal(card.serviceList.length, 4);
    assert.equal(card.invoices[0].total, 63_400);
    assert.equal(card.tickets[0].number, t.number);
  }
  await assert.rejects(repo.card('00000000-0000-0000-0000-000000000000', admin), (e) => e.code === 'client_not_found' && e.status === 404);
});

// ---- Reveal
test('reveal phone and bank: accountant gets data and an audit record; engineer and moderator get 403 without a record', async () => {
  const a = await alisher();
  const r = await repo.revealPhone(a.companyId, a.userId, accountant);
  assert.equal(r.phone, `+992 ${a.phone.slice(4, 6)} ${a.phone.slice(6, 9)} ${a.phone.slice(9, 11)} ${a.phone.slice(11)}`);
  const bank = await repo.revealBank(a.companyId, admin);
  assert.equal(bank.bic, '350101626');
  for (const actor of [engineer, moderator]) {
    await assert.rejects(repo.revealPhone(a.companyId, a.userId, actor), (e) => e.status === 403 && e.code === 'forbidden');
    await assert.rejects(repo.revealBank(a.companyId, actor), (e) => e.status === 403);
  }
  const phoneLog = await db.select().from(auditLog).where(and(eq(auditLog.action, 'client.phone.revealed'), eq(auditLog.entityId, a.userId)));
  assert.equal(phoneLog.length, 1);
  assert.equal(phoneLog[0].actorId, accountant.id);
  await assert.rejects(repo.revealBank(a.personId, admin), (e) => e.code === 'client_not_found', 'no bank details');
  const stranger = await user('client', 'Чужой');
  await assert.rejects(repo.revealPhone(a.companyId, stranger, admin), (e) => e.code === 'client_not_found', 'not a member');
});

// ---- Audit tab
test('audit tab: account, member, service, domain and invoice records, newest first, actor name, no meta', async () => {
  const a = await alisher();
  const svc = await service(a.companyId, 'domain');
  const [dom] = await db.insert(domains).values({ serviceId: svc, accountId: a.companyId, fqdn: `pamir-${sfx()}.tj`, registrantContactEncrypted: crypto.encrypt('{}'), expiresAt: new Date(Date.now() + 300 * DAY) }).returning();
  const inv = await invoice(a.companyId, 1000);
  const t0 = Date.now() - 10_000;
  await db.insert(auditLog).values([
    { actorId: null, action: 'auth.login.succeeded', entity: 'user', entityId: a.userId, meta: { ip: '10.0.0.1' }, createdAt: new Date(t0) },
    { actorId: admin.id, action: 'domain.nameservers.set', entity: 'domain', entityId: dom.id, createdAt: new Date(t0 + 1000) },
    { actorId: accountant.id, action: 'billing.payment.confirmed', entity: 'invoice', entityId: inv, createdAt: new Date(t0 + 2000) },
    { actorId: admin.id, action: 'service.provisioned', entity: 'service', entityId: svc, createdAt: new Date(t0 + 3000) },
    { actorId: admin.id, action: 'other.account', entity: 'account', entityId: a.personId, createdAt: new Date(t0 + 4000) },
  ]);
  await repo.revealBank(a.companyId, accountant);
  const log = await repo.audit(a.companyId);
  assert.deepEqual(log.map((e) => e.action), ['client.bank.revealed', 'service.provisioned', 'billing.payment.confirmed', 'domain.nameservers.set', 'auth.login.succeeded']);
  assert.equal(log[0].actor, 'Мадина Юсупова');
  assert.equal(log[4].actor, null);
  assert.ok(!('meta' in log[4]));
});

// ---- Account restriction
test('restrict and lift: reason required, repeated call does not duplicate audit, other account of the member untouched', async () => {
  const a = await alisher();
  await assert.rejects(repo.restrict(a.companyId, '  ', admin.id), (e) => e.code === 'restrict_reason_length' && e.status === 400);
  await repo.restrict(a.companyId, '  Долг 634 сомони ', admin.id);
  await repo.restrict(a.companyId, 'Ещё раз', admin.id);
  const r = await repo.restriction(a.companyId);
  assert.equal(r.blockedReason, 'Долг 634 сомони');
  assert.ok(r.blockedAt);
  assert.equal((await repo.restriction(a.personId)).blockedAt, null);
  const card = await repo.card(a.companyId, engineer);
  assert.equal(card.restriction.by, 'Дилноза Каримова');
  await repo.unrestrict(a.companyId, admin.id);
  await repo.unrestrict(a.companyId, admin.id);
  assert.equal((await repo.restriction(a.companyId)).blockedAt, null);
  const log = (await repo.audit(a.companyId)).map((e) => e.action);
  assert.deepEqual(log.filter((x) => x.startsWith('account.')), ['account.unrestricted', 'account.restricted']);
});
