// E2E-тесты заказа сервера на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-vps-ordering/specs/ordering/spec.md.
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor } = require('./_documents.js');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;
const sfx = randomBytes(4).toString('hex');
const live = `o-dyu-${sfx}`;
const build = `o-khj-${sfx}`;
const os = { ubuntu: `o-ubuntu-${sfx}`, off: `o-centos-${sfx}`, other: `o-debian-${sfx}` };
let planId, dedicatedId, addonId;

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
  await sql`INSERT INTO regions (id, name, lat, lon, status) VALUES (${live}, 'Душанбе', '38.56', '68.78', 'live'), (${build}, 'Худжанд', '40.28', '69.62', 'build')`;
  await sql`INSERT INTO os_templates (id, name, "group", is_active) VALUES (${os.ubuntu}, 'Ubuntu 24.04', 'os', true), (${os.off}, 'CentOS 7', 'os', false), (${os.other}, 'Debian 12', 'os', true)`;
  [{ id: planId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES ('vps', ${'vps-biz-' + sfx}, 'Бизнес', ${sql.json({ cpu: 2, ramGb: 4, diskGb: 80 })}, 18900) RETURNING id`;
  [{ id: dedicatedId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly, in_stock) VALUES ('dedicated', ${'ded-' + sfx}, 'Xeon', ${sql.json({ cpuModel: 'Xeon E-2236', ramGb: 64 })}, 150000, false) RETURNING id`;
  for (const id of [planId, dedicatedId]) {
    await sql`INSERT INTO plan_regions (plan_id, region_id) VALUES (${id}, ${live}), (${id}, ${build})`;
    await sql`INSERT INTO plan_os_templates (plan_id, os_template_id) VALUES (${id}, ${os.ubuntu}), (${id}, ${os.off})`;
  }
  [{ id: addonId }] = await sql`INSERT INTO addons (code, name, price_monthly) VALUES (${'backup-' + sfx}, 'Резервные копии', 3000) RETURNING id`;
  await sql`INSERT INTO period_discounts (months, percent) VALUES (3, 5) ON CONFLICT (months) DO UPDATE SET percent = 5`;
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

const randomPhone = () => '+99293' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `o${randomBytes(6).toString('hex')}@example.tj`;
const company = { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе, Рудаки 1' };

async function registerClient({ approved = true } = {}) {
  const phone = randomPhone();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'company', fullName: 'Алишер Рахимов', email: randomEmail(), password: 'correct-horse-battery', acceptTerms: true, company, documents: await documentsFor(base, 'company', { phone, registrationToken: v.json.token }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const me = await call('GET', '/v1/auth/me', { cookie: r.cookie });
  const accountId = me.json.accounts[0].id;
  if (approved) await sql`UPDATE accounts SET review_status = 'approved' WHERE id = ${accountId}`;
  return { cookie: r.cookie, accountId };
}

const order = (over = {}) => ({
  planId, regionId: live, osTemplateId: os.ubuntu, periodMonths: 3, hostname: 'vps-1042', addonIds: [addonId], expectedTotal: 62415, acceptTerms: true, ...over,
});

describe('ordering', () => {
  let client;
  before(async () => { client = await registerClient(); });

  test('quote: Бизнес + резервные копии на 3 месяца → 657,00 / 32,85 / 624,15 сомони', async () => {
    const q = await call('POST', '/v1/orders/quote', { cookie: client.cookie, body: { planId, periodMonths: 3, addonIds: [addonId] } });
    assert.equal(q.status, 200, JSON.stringify(q.json));
    assert.deepEqual(q.json, { full: 65700, discount: 3285, total: 62415, renewPrice: 21900, discountPercent: 5 });
  });

  test('quote needs a session', async () => {
    assert.equal((await call('POST', '/v1/orders/quote', { body: { planId, periodMonths: 1 } })).status, 401);
  });

  test('checkout: order awaiting payment and invoice INV-<year>-NNNN due in 3 days', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order() });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.status, 'awaiting_payment');
    assert.equal(r.json.total, 62415);
    assert.equal(r.json.invoice.total, 62415);
    assert.match(r.json.invoice.label, /^INV-\d{4}-\d{4,}$/);
    const [inv] = await sql`SELECT created_at, due_at, kind, status FROM invoices WHERE id = ${r.json.invoice.id}`;
    assert.equal(inv.due_at - inv.created_at, 3 * 24 * 3600 * 1000);
    assert.deepEqual([inv.kind, inv.status], ['order', 'open']);
    const [o] = await sql`SELECT account_id, terms_accepted_at FROM orders WHERE id = ${r.json.id}`;
    assert.equal(o.account_id, client.accountId);
    assert.ok(o.terms_accepted_at);
  });

  test('price in the request is ignored: unknown fields are not stored, higher expected total → server total', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: { ...order({ expectedTotal: 99999 }), price: 1, total: 1 } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.total, 62415);
    const [it] = await sql`SELECT price, renew_price FROM order_items WHERE order_id = ${r.json.id}`;
    assert.deepEqual([it.price, it.renew_price], [62415, 21900]);
  });

  test('region in status build → 422 region_unavailable on regionId', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order({ regionId: build }) });
    assert.deepEqual([r.status, r.json.code, r.json.details.field], [422, 'region_unavailable', 'regionId']);
  });

  test('OS switched off or not linked to the plan → 422 os_unavailable', async () => {
    for (const osTemplateId of [os.off, os.other]) {
      const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order({ osTemplateId }) });
      assert.deepEqual([r.status, r.json.code, r.json.details.field], [422, 'os_unavailable', 'osTemplateId']);
    }
  });

  test('unknown add-on → 422 addon_unavailable', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order({ addonIds: ['00000000-0000-4000-8000-000000000000'] }) });
    assert.deepEqual([r.status, r.json.code], [422, 'addon_unavailable']);
  });

  test('terms not accepted → validation_failed', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order({ acceptTerms: false }) });
    assert.deepEqual([r.status, r.json.details.fields.acceptTerms], [400, 'terms_required']);
  });

  test('price raised → 409 price_changed with new total; price lowered → order at new price', async () => {
    await sql`UPDATE plans SET price_monthly = 19900 WHERE id = ${planId}`;
    try {
      const up = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order() });
      assert.deepEqual([up.status, up.json.code, up.json.details.total], [409, 'price_changed', 65265]);
      assert.equal(up.json.message, 'Цена изменилась: теперь 652,65 сомони');
      assert.equal(up.json.details.field, undefined, 'price_changed is shown on the review step');
      await sql`UPDATE plans SET price_monthly = 17900 WHERE id = ${planId}`;
      const down = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order() });
      assert.equal(down.status, 201, JSON.stringify(down.json));
      assert.equal(down.json.total, 59565);
    } finally {
      await sql`UPDATE plans SET price_monthly = 18900 WHERE id = ${planId}`;
    }
  });

  test('withdrawn plan → 409 plan_unavailable on planId', async () => {
    await sql`UPDATE plans SET is_public = false WHERE id = ${planId}`;
    try {
      const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order() });
      assert.deepEqual([r.status, r.json.code, r.json.details.field], [409, 'plan_unavailable', 'planId']);
      const q = await call('POST', '/v1/orders/quote', { cookie: client.cookie, body: { planId, periodMonths: 1 } });
      assert.deepEqual([q.status, q.json.code], [409, 'plan_unavailable']);
    } finally {
      await sql`UPDATE plans SET is_public = true WHERE id = ${planId}`;
    }
  });

  test('dedicated plan cannot be ordered as VPS', async () => {
    const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: order({ planId: dedicatedId, addonIds: [] }) });
    assert.deepEqual([r.status, r.json.code], [409, 'plan_unavailable']);
  });

  test('dedicated build on request is orderable', async () => {
    const q = await call('POST', '/v1/orders/quote', { cookie: client.cookie, body: { planId: dedicatedId, periodMonths: 1 } });
    const r = await call('POST', '/v1/orders/dedicated', { cookie: client.cookie, body: order({ planId: dedicatedId, periodMonths: 1, addonIds: [], hostname: 'ded-1001', expectedTotal: q.json.total }) });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.total, 150000);
  });

  test('account not approved → 403 account_not_approved, no order', async () => {
    const pending = await registerClient({ approved: false });
    const r = await call('POST', '/v1/orders/vps', { cookie: pending.cookie, body: order() });
    assert.deepEqual([r.status, r.json.code], [403, 'account_not_approved']);
    const rows = await sql`SELECT id FROM orders WHERE account_id = ${pending.accountId}`;
    assert.equal(rows.length, 0);
  });
});
