// E2E-тесты доменов и DNS на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-domain-ordering/specs (domains, service-provisioning).
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor } = require('./_documents.js');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;
const sfx = randomBytes(4).toString('hex');
/** Метки уникальны на запуск: fqdn в domains уникален на всю базу. */
const label = (s) => `${s}-${sfx}`;
let registrar;
const registrarCalls = [];

before(async () => {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = 'ayon_test'`;
  if (!exists) await admin.unsafe('CREATE DATABASE "ayon_test"');
  await admin.end();
  const m = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(m), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  await m.end();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev', STORAGE_PROVIDER: 'disk', STORAGE_DIR: require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-docs-')), REGISTRY_WHOIS_HOST: '',
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const api = require('../dist/index.js');
  app = await api.createApi();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  // Регистратор: свободно всё, кроме «taken-…»; вызовы записываются.
  registrar = app.get(api.PROVIDERS).registrars.get('manual');
  registrar.checkAvailability = async (names) => {
    registrarCalls.push(...names);
    return Object.fromEntries(names.map((n) => [n, !n.startsWith('taken-')]));
  };
  sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
  // Зоны каталога из спеки: .tj — 150,00, .com.tj — 95,00 сомони в год. Старые зоны других запусков снимаем с продажи.
  await sql`UPDATE plans SET in_stock = false WHERE kind = 'domain'`;
  await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES
    ('domain', ${'domain-tj-' + sfx}, '.tj', ${sql.json({ tld: '.tj', renewPrice: 15000 })}, 15000),
    ('domain', ${'domain-comtj-' + sfx}, '.com.tj', ${sql.json({ tld: '.com.tj', renewPrice: 9500 })}, 9500)`;
});
after(async () => {
  const db = app?.get(require('../dist/index.js').DB);
  await app?.close();
  await db?.$client?.end();
  await sql?.end();
});

async function call(method, path, { body, cookie } = {}) {
  const h = { 'content-type': 'application/json', 'x-requested-with': 'ayon' };
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, cookie: setCookie[0]?.split(';')[0] };
}

const randomPhone = () => '+99295' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `d${randomBytes(6).toString('hex')}@example.tj`;

async function registerClient(name = 'ООО «Памир Трейд»') {
  const phone = randomPhone();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'company', fullName: 'Алишер Рахимов', email: randomEmail(), password: 'correct-horse-battery', acceptTerms: true, company: { name, taxId: '020012345', legalAddress: 'Душанбе, Рудаки 1' }, documents: await documentsFor(base, 'company', { phone, registrationToken: v.json.token }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const me = await call('GET', '/v1/auth/me', { cookie: r.cookie });
  const accountId = me.json.accounts[0].id;
  await sql`UPDATE accounts SET review_status = 'approved' WHERE id = ${accountId}`;
  return { cookie: r.cookie, accountId };
}

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

const balance = async (accountId) => (await sql`SELECT balance_cache FROM accounts WHERE id = ${accountId}`)[0].balance_cache;

describe('domains', () => {
  let adminCookie, accountantCookie, engineerCookie, client, other;
  before(async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Админ', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    adminCookie = await staffFirstLogin(email, 'temporary-admin-1');
    for (const [role, set] of [['engineer', (c) => (engineerCookie = c)], ['accountant', (c) => (accountantCookie = c)]]) {
      const e = randomEmail();
      await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName: role, email: e, role, tempPassword: `temporary-${role}-1` } });
      set(await staffFirstLogin(e, `temporary-${role}-1`));
    }
    client = await registerClient();
    other = await registerClient('ООО «Чужой»');
  });

  /** Оформить заказ на имена; сумма — по ценам зон. */
  async function orderNames(who, names) {
    const s = await call('GET', `/v1/domains/search?q=${encodeURIComponent(names[0])}`, { cookie: who.cookie });
    const prices = { '.tj': 15000, '.com.tj': 9500 };
    const total = names.reduce((sum, n) => sum + prices[n.endsWith('.com.tj') ? '.com.tj' : '.tj'], 0);
    assert.ok(s.status === 200 || s.status === 429);
    const r = await call('POST', '/v1/orders/domains', { cookie: who.cookie, body: { names, expectedTotal: total, acceptTerms: true } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    return r.json;
  }
  async function pay(invoice) {
    const p = await call('POST', `/v1/admin/invoices/${invoice.id}/payments`, { cookie: accountantCookie, body: { amount: invoice.total, documentNumber: `PP-${randomBytes(4).toString('hex')}` } });
    assert.equal(p.json.settled, true, JSON.stringify(p.json));
  }
  async function queueTask(fqdn, kind = 'register') {
    const q = await call('GET', '/v1/admin/provisioning-tasks', { cookie: engineerCookie });
    assert.equal(q.status, 200, JSON.stringify(q.json));
    return q.json.find((t) => t.domain?.fqdn === fqdn && t.domain.kind === kind);
  }
  const inAYear = () => new Date(Date.now() + 365 * 86_400_000).toISOString();
  /** Зарегистрированный домен клиента: заказ, оплата, «Зарегистрирован». */
  async function registered(who, fqdn) {
    const o = await orderNames(who, [fqdn]);
    await pay(o.invoice);
    const task = await queueTask(fqdn);
    const r = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete-domain`, { cookie: engineerCookie, body: { outcome: 'registered', expiresAt: inAYear() } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json.domainId;
  }

  // ---------------------------------------------------------------- поиск

  test('Search: name held by an AYON client is taken without asking the registrar', async () => {
    const fqdn = `${label('held')}.tj`;
    await registered(other, fqdn);
    registrarCalls.length = 0;
    const r = await call('GET', `/v1/domains/search?q=${label('Held')}.TJ`, { cookie: client.cookie });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.results.map((x) => [x.fqdn, x.availability, x.price]), [[fqdn, 'taken', null], [`${label('held')}.com.tj`, 'free', 9500]]);
    assert.deepEqual(registrarCalls, [`${label('held')}.com.tj`]);
  });

  test('Search: invalid name and unknown zone', async () => {
    const who = await registerClient();
    assert.equal((await call('GET', '/v1/domains/search?q=-pamir', { cookie: who.cookie })).json.code, 'domain_name_invalid');
    assert.equal((await call('GET', '/v1/domains/search?q=pamir.ru', { cookie: who.cookie })).json.code, 'domain_zone_unsupported');
  });

  test('Search: 11th search in a minute → 429 domain_search_limited', async () => {
    const who = await registerClient();
    for (let i = 0; i < 10; i++) assert.equal((await call('GET', `/v1/domains/search?q=${label('lim' + i)}`, { cookie: who.cookie })).status, 200);
    const r = await call('GET', `/v1/domains/search?q=${label('lim-x')}`, { cookie: who.cookie });
    assert.equal(r.status, 429);
    assert.equal(r.json.code, 'domain_search_limited');
  });

  // ---------------------------------------------------------------- оформление

  test('Two names in one order: one invoice for 245,00 сомони', async () => {
    const who = await registerClient();
    const o = await orderNames(who, [`${label('two')}.tj`, `${label('two')}.com.tj`]);
    assert.equal(o.invoice.total, 24500);
    const items = await sql`SELECT count(*)::int AS n FROM order_items WHERE order_id = ${o.id}`;
    assert.equal(items[0].n, 2);
  });

  test('Company without tax ID → registrant_incomplete; data is sealed, not stored in clear', async () => {
    const who = await registerClient();
    await sql`UPDATE accounts SET tax_id = NULL WHERE id = ${who.accountId}`;
    const r = await call('POST', '/v1/orders/domains', { cookie: who.cookie, body: { names: [`${label('noinn')}.tj`], expectedTotal: 15000, acceptTerms: true } });
    assert.equal(r.status, 422);
    assert.equal(r.json.code, 'registrant_incomplete');
    assert.deepEqual(r.json.details.missing, ['tax_id']);
    const ok = await orderNames(client, [`${label('sealed')}.tj`]);
    const [item] = await sql`SELECT config FROM order_items WHERE order_id = ${ok.id}`;
    assert.ok(item.config.registrant && !item.config.registrant.includes('020012345'));
  });

  test('Same name paid twice: the second payment goes to the balance', async () => {
    const fqdn = `${label('race')}.tj`;
    const a = await registerClient();
    const b = await registerClient();
    const oa = await orderNames(a, [fqdn]);
    const ob = await orderNames(b, [fqdn]);
    await pay(oa.invoice);
    const before = await balance(b.accountId);
    await pay(ob.invoice);
    assert.equal(await balance(b.accountId), before + 15000);
    const [svc] = await sql`SELECT s.status FROM services s JOIN order_items i ON i.service_id = s.id WHERE i.order_id = ${ob.id}`;
    assert.equal(svc.status, 'failed');
    const [ev] = await sql`SELECT payload FROM outbox_events WHERE kind = 'domain-registration-failed' AND payload->>'fqdn' = ${fqdn}`;
    assert.ok(ev, 'client gets "registration failed" event');
  });

  // ---------------------------------------------------------------- задачи сотрудника

  test('Domain registered: active, expiry set, zone published', async () => {
    const fqdn = `${label('reg')}.tj`;
    const id = await registered(client, fqdn);
    const d = await call('GET', `/v1/domains/${id}`, { cookie: client.cookie });
    assert.equal(d.json.status, 'active');
    assert.ok(d.json.expiresAt);
    assert.deepEqual(d.json.nameservers, ['ns1.ayon.tj', 'ns2.ayon.tj']);
    const ev = await sql`SELECT 1 FROM outbox_events WHERE kind = 'dns-changed' AND aggregate_id = ${id}`;
    assert.ok(ev.length >= 1);
  });

  test('One of two names taken: 95,00 сомони back to balance, order is not refunded', async () => {
    const who = await registerClient();
    const tj = `${label('half')}.tj`;
    const comtj = `${label('half')}.com.tj`;
    const o = await orderNames(who, [tj, comtj]);
    await pay(o.invoice);
    const before = await balance(who.accountId);
    const task = await queueTask(comtj);
    const r = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete-domain`, { cookie: engineerCookie, body: { outcome: 'taken' } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(await balance(who.accountId), before + 9500);
    const [order] = await sql`SELECT status FROM orders WHERE id = ${o.id}`;
    assert.notEqual(order.status, 'refunded');
    assert.ok(await queueTask(tj), '.tj stays in the registration queue');
  });

  test('Two engineers close the same task: second gets task_already_done', async () => {
    const fqdn = `${label('twice')}.tj`;
    const o = await orderNames(client, [fqdn]);
    await pay(o.invoice);
    const task = await queueTask(fqdn);
    const body = { outcome: 'registered', expiresAt: inAYear() };
    assert.equal((await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete-domain`, { cookie: engineerCookie, body })).status, 200);
    const second = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete-domain`, { cookie: adminCookie, body });
    assert.equal(second.status, 409);
    assert.equal(second.json.code, 'task_already_done');
  });

  test('Date in the past → domain_expiry_invalid; registrant is shown to staff and audited', async () => {
    const fqdn = `${label('past')}.tj`;
    const o = await orderNames(client, [fqdn]);
    await pay(o.invoice);
    const task = await queueTask(fqdn);
    assert.equal(task.domain.price, 15000);
    const r = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete-domain`, { cookie: engineerCookie, body: { outcome: 'registered', expiresAt: new Date(Date.now() - 86_400_000).toISOString() } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'domain_expiry_invalid');
    const reg = await call('GET', `/v1/admin/provisioning-tasks/${task.id}/registrant`, { cookie: engineerCookie });
    assert.equal(reg.status, 200, JSON.stringify(reg.json));
    assert.equal(reg.json.contact.kind, 'company');
    assert.equal(reg.json.contact.taxId, '020012345');
    const audit = await sql`SELECT 1 FROM audit_log WHERE action = 'domain.registrant.viewed' AND meta->>'taskId' = ${task.id}`;
    assert.equal(audit.length, 1);
    assert.equal((await call('GET', `/v1/admin/provisioning-tasks/${task.id}/registrant`, { cookie: client.cookie })).status, 403);
  });

  // ---------------------------------------------------------------- кабинет

  test('Renewal invoice; second click returns the same invoice; foreign domain → 404', async () => {
    const who = await registerClient();
    const id = await registered(who, `${label('renew')}.tj`);
    const r1 = await call('POST', `/v1/domains/${id}/renew`, { cookie: who.cookie });
    assert.equal(r1.status, 200, JSON.stringify(r1.json));
    assert.equal(r1.json.paidFromBalance, false);
    const [inv] = await sql`SELECT kind, total FROM invoices WHERE id = ${r1.json.invoiceId}`;
    assert.deepEqual([inv.kind, inv.total], ['renewal', 15000]);
    const r2 = await call('POST', `/v1/domains/${id}/renew`, { cookie: who.cookie });
    assert.equal(r2.json.invoiceId, r1.json.invoiceId);
    assert.equal((await call('GET', `/v1/domains/${id}`, { cookie: other.cookie })).status, 404);
    assert.equal((await call('POST', `/v1/domains/${id}/renew`, { cookie: other.cookie })).status, 404);
    const p = await call('PATCH', `/v1/domains/${id}`, { cookie: who.cookie, body: { autoRenew: false } });
    assert.equal(p.json.autoRenew, false);
  });

  test('DNS records: CNAME on @ rejected; own nameservers hide records; back to AYON DNS keeps them', async () => {
    const who = await registerClient();
    const fqdn = `${label('dns')}.tj`;
    const id = await registered(who, fqdn);
    const bad = await call('POST', `/v1/domains/${id}/records`, { cookie: who.cookie, body: { type: 'CNAME', name: '@', value: 'shop.example.com', ttl: 3600 } });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.code, 'dns_record_invalid');
    assert.equal(bad.json.details.reason, 'cname_root');
    const a = await call('POST', `/v1/domains/${id}/records`, { cookie: who.cookie, body: { type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300 } });
    assert.equal(a.status, 201, JSON.stringify(a.json));
    assert.equal((await call('POST', `/v1/domains/${id}/records`, { cookie: other.cookie, body: { type: 'A', name: 'x', value: '203.0.113.41', ttl: 300 } })).status, 404);

    const ns = await call('PUT', `/v1/domains/${id}/nameservers`, { cookie: who.cookie, body: { mode: 'custom', hosts: ['ns1.example.com', 'ns2.example.com'] } });
    assert.equal(ns.status, 200, JSON.stringify(ns.json));
    assert.deepEqual(ns.json, { nameservers: ['ns1.example.com', 'ns2.example.com'], usesAyonDns: false });
    assert.ok(await queueTask(fqdn, 'nameservers'), 'set_nameservers task is queued');
    const blocked = await call('POST', `/v1/domains/${id}/records`, { cookie: who.cookie, body: { type: 'A', name: 'www', value: '203.0.113.42', ttl: 300 } });
    assert.equal(blocked.json.code, 'dns_external_ns');
    const one = await call('PUT', `/v1/domains/${id}/nameservers`, { cookie: who.cookie, body: { mode: 'custom', hosts: ['ns1.example.com'] } });
    assert.equal(one.json.code, 'dns_nameservers_invalid');

    const back = await call('PUT', `/v1/domains/${id}/nameservers`, { cookie: who.cookie, body: { mode: 'ayon' } });
    assert.equal(back.json.usesAyonDns, true);
    const list = await call('GET', `/v1/domains/${id}/records`, { cookie: who.cookie });
    assert.deepEqual(list.json.map((r) => [r.type, r.name, r.value]), [['A', 'shop', '203.0.113.40']]);
    const del = await call('DELETE', `/v1/domains/${id}/records/${a.json.id}`, { cookie: who.cookie });
    assert.equal(del.status, 204);
  });

  test('Registering domain: records are not available yet; my domains list excludes them from services', async () => {
    const who = await registerClient();
    const fqdn = `${label('wait')}.tj`;
    const o = await orderNames(who, [fqdn]);
    await pay(o.invoice);
    const list = await call('GET', '/v1/domains', { cookie: who.cookie });
    const d = list.json.find((x) => x.fqdn === fqdn);
    assert.equal(d.status, 'registering');
    const r = await call('POST', `/v1/domains/${d.id}/records`, { cookie: who.cookie, body: { type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300 } });
    assert.equal(r.json.code, 'dns_not_ready');
    const services = await call('GET', '/v1/services', { cookie: who.cookie });
    assert.equal(services.json.length, 0);
  });

  test('Admin marks only an expired domain as deleted; engineer sees the list but cannot delete', async () => {
    const who = await registerClient();
    const fqdn = `${label('del')}.tj`;
    const id = await registered(who, fqdn);
    assert.equal((await call('POST', `/v1/admin/domains/${id}/delete`, { cookie: adminCookie })).json.code, 'domain_not_expired');
    await sql`UPDATE domains SET expires_at = now() - interval '1 day' WHERE id = ${id}`;
    const list = await call('GET', '/v1/admin/domains/expired', { cookie: engineerCookie });
    assert.ok(list.json.some((x) => x.id === id && x.fqdn === fqdn));
    assert.equal((await call('POST', `/v1/admin/domains/${id}/delete`, { cookie: engineerCookie })).status, 403);
    assert.equal((await call('POST', `/v1/admin/domains/${id}/delete`, { cookie: adminCookie })).status, 204);
    assert.ok(!(await call('GET', '/v1/admin/domains/expired', { cookie: engineerCookie })).json.some((x) => x.id === id));
    const d = await call('GET', `/v1/domains/${id}`, { cookie: who.cookie });
    assert.equal(d.json.status, 'deleted');
  });
});
