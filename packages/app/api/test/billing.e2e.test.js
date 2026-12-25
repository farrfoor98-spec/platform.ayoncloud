// E2E-тесты счетов и оплаты на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-manual-billing/specs/billing и specs/ordering.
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
const live = `b-dyu-${sfx}`;
const osId = `b-ubuntu-${sfx}`;
let planId;

before(async () => {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = 'ayon_test'`;
  if (!exists) await admin.unsafe('CREATE DATABASE "ayon_test"');
  await admin.end();
  const m = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(m), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  await m.end();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev', STORAGE_PROVIDER: 'disk', STORAGE_DIR: require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-docs-')),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const { createApi } = require('../dist/main.js');
  app = await createApi();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
  await sql`INSERT INTO regions (id, name, lat, lon, status) VALUES (${live}, 'Душанбе', '38.56', '68.78', 'live')`;
  await sql`INSERT INTO os_templates (id, name, "group", is_active) VALUES (${osId}, 'Ubuntu 24.04', 'os', true)`;
  [{ id: planId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES ('vps', ${'vps-bill-' + sfx}, 'Бизнес', ${sql.json({ cpu: 2, ramGb: 4, diskGb: 80 })}, 20805) RETURNING id`;
  await sql`INSERT INTO plan_regions (plan_id, region_id) VALUES (${planId}, ${live})`;
  await sql`INSERT INTO plan_os_templates (plan_id, os_template_id) VALUES (${planId}, ${osId})`;
  await sql`INSERT INTO period_discounts (months, percent) VALUES (3, 0) ON CONFLICT (months) DO UPDATE SET percent = 0`;
});
after(async () => {
  if (sql) await sql`INSERT INTO period_discounts (months, percent) VALUES (3, 5) ON CONFLICT (months) DO UPDATE SET percent = 5`;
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

const randomPhone = () => '+99294' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `b${randomBytes(6).toString('hex')}@example.tj`;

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

// 208,05 × 3 = 624,15 сомони
const order = (client, hostname = `vps-${randomBytes(2).toString('hex')}`) => call('POST', '/v1/orders/vps', {
  cookie: client.cookie, body: { planId, regionId: live, osTemplateId: osId, periodMonths: 3, hostname, addonIds: [], expectedTotal: 62415, acceptTerms: true },
});

describe('billing', () => {
  let adminCookie, accountantCookie, engineerCookie, client;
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
  });

  test('client opens an unpaid invoice: amount, purpose, payee, due date', async () => {
    const o = await order(client);
    assert.equal(o.status, 201, JSON.stringify(o.json));
    assert.equal(o.json.invoice.paidFromBalance, false);
    const r = await call('GET', `/v1/invoices/${o.json.invoice.id}`, { cookie: client.cookie });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.total, 62415);
    assert.equal(r.json.amountDue, 62415);
    assert.equal(r.json.status, 'open');
    assert.equal(r.json.overdue, false);
    assert.equal(r.json.purpose, `Оплата по счёту ${o.json.invoice.label}`);
    assert.equal(r.json.payee.sample, true);
    assert.equal(r.json.order.number, o.json.number);
    assert.equal(r.json.lines.length, 1);
    const list = await call('GET', '/v1/invoices', { cookie: client.cookie });
    assert.equal(list.json.invoices[0].id, o.json.invoice.id);
    assert.equal(list.json.balance, 0);
  });

  test("someone else's invoice → 404, without a session → 401", async () => {
    const o = await order(client);
    const stranger = await registerClient('ООО Чужой');
    const r = await call('GET', `/v1/invoices/${o.json.invoice.id}`, { cookie: stranger.cookie });
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'invoice_not_found');
    assert.equal((await call('GET', `/v1/invoices/${o.json.invoice.id}/pdf`, { cookie: stranger.cookie })).status, 404);
    assert.equal((await call('GET', '/v1/invoices')).status, 401);
  });

  test('PDF: application/pdf with INV-<year>-<number>.pdf', async () => {
    const o = await order(client);
    const res = await fetch(`${base}/v1/invoices/${o.json.invoice.id}/pdf`, { headers: { cookie: client.cookie, 'x-requested-with': 'ayon' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.equal(res.headers.get('content-disposition'), `attachment; filename="${o.json.invoice.label}.pdf"`);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(buf.length > 2000);
  });

  test('accountant confirms a transfer: invoice paid, order provisioning, audit', async () => {
    const o = await order(client);
    const doc = `PP-5521-${sfx}`;
    const r = await call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie: accountantCookie, body: { amount: 62415, documentNumber: ` ${doc} ` } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.alreadyRecorded, r.json.settled, r.json.invoice.status], [false, true, 'paid']);
    const [ord] = await sql`SELECT status FROM orders WHERE id = ${o.json.id}`;
    assert.equal(ord.status, 'provisioning');
    const [a] = await sql`SELECT meta FROM audit_log WHERE entity_id = ${o.json.invoice.id} AND action = 'billing.payment.confirmed'`;
    assert.equal(a.meta.documentNumber, doc);
    const inv = await call('GET', `/v1/invoices/${o.json.invoice.id}`, { cookie: client.cookie });
    assert.equal(inv.json.status, 'paid');
    assert.equal(inv.json.amountDue, 0);
    // та же платёжка ещё раз — «уже зачислен» с номером счёта, без изменений
    const again = await call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie: accountantCookie, body: { amount: 62415, documentNumber: doc } });
    assert.equal(again.status, 200);
    assert.equal(again.json.alreadyRecorded, true);
    assert.equal(again.json.invoice.label, o.json.invoice.label);
    // новая платёжка по оплаченному счёту → 409
    const paid = await call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie: accountantCookie, body: { amount: 100, documentNumber: `${doc}-2` } });
    assert.equal(paid.status, 409);
    assert.equal(paid.json.code, 'invoice_not_open');
  });

  test('client and engineer cannot confirm (403), nothing changes', async () => {
    const o = await order(client);
    for (const cookie of [client.cookie, engineerCookie]) {
      const r = await call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie, body: { amount: 62415, documentNumber: `X-${sfx}` } });
      assert.equal(r.status, 403);
    }
    const [inv] = await sql`SELECT status FROM invoices WHERE id = ${o.json.invoice.id}`;
    assert.equal(inv.status, 'open');
  });

  test('partial payment: balance, amount due; then overpay; next checkout pays from balance', async () => {
    const c = await registerClient();
    const o = await order(c);
    const pay = (amount, n) => call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie: adminCookie, body: { amount, documentNumber: `P-${sfx}-${n}` } });
    const r1 = await pay(50000, 1);
    assert.deepEqual([r1.json.settled, r1.json.balance], [false, 50000]);
    const inv = await call('GET', `/v1/invoices/${o.json.invoice.id}`, { cookie: c.cookie });
    assert.deepEqual([inv.json.status, inv.json.amountDue, inv.json.balance], ['open', 12415, 50000]);
    const r2 = await pay(12415 + 70000, 2);
    assert.deepEqual([r2.json.settled, r2.json.balance], [true, 70000]);
    const next = await order(c);
    assert.equal(next.status, 201, JSON.stringify(next.json));
    assert.equal(next.json.invoice.paidFromBalance, true);
    assert.equal(next.json.status, 'provisioning');
    const list = await call('GET', '/v1/invoices', { cookie: c.cookie });
    assert.equal(list.json.balance, 7585);
  });

  test('admin lists: all staff read; search by label and client; orders with status filter', async () => {
    const c = await registerClient(`ООО Поиск ${sfx}`);
    const o = await order(c, 'vps-search');
    for (const cookie of [engineerCookie, accountantCookie]) {
      const r = await call('GET', `/v1/admin/invoices?q=${encodeURIComponent(o.json.invoice.label)}`, { cookie });
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.items.map((i) => i.id), [o.json.invoice.id]);
      assert.equal(r.json.items[0].account.name, `ООО Поиск ${sfx}`);
      assert.equal(r.json.items[0].amountDue, 62415);
    }
    const byName = await call('GET', `/v1/admin/orders?q=${encodeURIComponent(`Поиск ${sfx}`)}&status=awaiting_payment`, { cookie: engineerCookie });
    assert.equal(byName.status, 200, JSON.stringify(byName.json));
    assert.equal(byName.json.items.length, 1);
    const row = byName.json.items[0];
    assert.deepEqual([row.number, row.total, row.status, row.invoice.label], [o.json.number, 62415, 'awaiting_payment', o.json.invoice.label]);
    assert.deepEqual(row.lines, [{ planName: 'Бизнес', hostname: 'vps-search' }]);
    assert.equal((await call('GET', `/v1/admin/orders?q=${encodeURIComponent(`Поиск ${sfx}`)}&status=provisioning`, { cookie: engineerCookie })).json.items.length, 0);
    assert.equal((await call('GET', '/v1/admin/orders', { cookie: c.cookie })).status, 403);
  });

  test('validation: amount must be positive, document number required', async () => {
    const o = await order(client);
    const r = await call('POST', `/v1/admin/invoices/${o.json.invoice.id}/payments`, { cookie: accountantCookie, body: { amount: 0, documentNumber: '  ' } });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.json.details.fields).sort(), ['amount', 'documentNumber']);
  });
});
