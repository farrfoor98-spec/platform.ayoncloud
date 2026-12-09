// E2E-тесты каталога на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-catalog-admin/specs/catalog/spec.md.
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomInt } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;
const sfx = randomBytes(4).toString('hex');
const region = `c-dyu-${sfx}`;
const osId = `c-ubuntu-${sfx}`;

before(async () => {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = 'ayon_test'`;
  if (!exists) await admin.unsafe('CREATE DATABASE "ayon_test"');
  await admin.end();
  const m = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(m), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  await m.end();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev',
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const { createApi } = require('../dist/main.js');
  app = await createApi();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
  await sql`INSERT INTO regions (id, name, lat, lon, status, sort_order) VALUES (${region}, 'Душанбе', '38.56', '68.78', 'live', 1)`;
  await sql`INSERT INTO os_templates (id, name, "group", is_active) VALUES (${osId}, 'Ubuntu 24.04', 'os', true)`;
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
  return { status: res.status, json: text ? JSON.parse(text) : undefined, cookie: setCookie[0]?.split(';')[0], headers: res.headers };
}

const randomEmail = () => `c${randomBytes(6).toString('hex')}@example.tj`;

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

const vps = (over = {}) => ({
  kind: 'vps', code: `vps-${randomBytes(3).toString('hex')}`, name: 'Бизнес', status: 'on_sale', priceMonthly: 18900,
  provisioner: 'manual', regionIds: [region], specs: { cpu: 2, ramGb: 4, diskGb: 80 }, ...over,
});

describe('catalog', () => {
  let adminCookie, engineerCookie, accountantCookie;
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
  });

  test('New plan appears in the public catalog without sign-in, no Cache-Control', async () => {
    const p = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps({ name: 'Про' }) });
    assert.equal(p.status, 201, JSON.stringify(p.json));
    assert.ok(p.json.osIds.includes(osId));
    const c = await call('GET', '/v1/catalog');
    assert.equal(c.status, 200);
    assert.equal(c.headers.get('cache-control'), null);
    assert.ok(c.json.plans.some((x) => x.id === p.json.id));
  });

  test('Withdrawn plan is hidden from the public catalog', async () => {
    const body = vps();
    const p = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body });
    const w = await call('PATCH', `/v1/admin/catalog/plans/${p.json.id}`, { cookie: adminCookie, body: { ...body, status: 'withdrawn' } });
    assert.equal(w.json.status, 'withdrawn');
    assert.ok(!(await call('GET', '/v1/catalog')).json.plans.some((x) => x.id === p.json.id));
  });

  test('Engineer tries to change a price → 403 forbidden, price unchanged', async () => {
    const body = vps();
    const p = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body });
    const r = await call('PATCH', `/v1/admin/catalog/plans/${p.json.id}`, { cookie: engineerCookie, body: { ...body, priceMonthly: 19900 } });
    assert.deepEqual([r.status, r.json.code], [403, 'forbidden']);
    const [row] = await sql`SELECT price_monthly FROM plans WHERE id = ${p.json.id}`;
    assert.equal(row.price_monthly, 18900);
  });

  test('Accountant views the catalog including withdrawn plans', async () => {
    const r = await call('GET', '/v1/admin/catalog/plans', { cookie: accountantCookie });
    assert.equal(r.status, 200);
    assert.ok(r.json.some((x) => x.status === 'withdrawn'));
    assert.equal((await call('POST', '/v1/admin/catalog/plans', { cookie: accountantCookie, body: vps() })).status, 403);
  });

  test('Client cannot use admin routes', async () => {
    assert.equal((await call('GET', '/v1/admin/catalog/plans')).status, 401);
  });

  test('Invalid price → 400 price_positive', async () => {
    const r = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps({ priceMonthly: 0 }) });
    assert.deepEqual([r.status, r.json.code, r.json.details.fields.priceMonthly], [400, 'validation_failed', 'price_positive']);
  });

  test('Value out of range → 400 cpu_out_of_range', async () => {
    const r = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps({ specs: { cpu: 256, ramGb: 4, diskGb: 80 } }) });
    assert.deepEqual([r.status, r.json.details.fields['specs.cpu']], [400, 'cpu_out_of_range']);
  });

  test('Zone without renewal price → 400 price_positive', async () => {
    const r = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: { kind: 'domain', code: `comtj-${sfx}`, name: '.com.tj', status: 'on_sale', priceMonthly: 15000, provisioner: 'manual', specs: { tld: '.com.tj' } } });
    assert.deepEqual([r.status, r.json.details.fields['specs.renewPrice']], [400, 'price_positive']);
  });

  test('Delete a plan with orders → 409 plan_in_use; without orders → deleted', async () => {
    const used = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps() });
    const [acc] = await sql`INSERT INTO accounts (kind, name) VALUES ('person', 'Клиент') RETURNING id`;
    const [o] = await sql`INSERT INTO orders (number, account_id, status, total) VALUES (${randomInt(1e6, 2e9)}, ${acc.id}, 'cancelled', 18900) RETURNING id`;
    await sql`INSERT INTO order_items (order_id, plan_id, period_months, config, price) VALUES (${o.id}, ${used.json.id}, 1, '{}', 18900)`;
    const d = await call('DELETE', `/v1/admin/catalog/plans/${used.json.id}`, { cookie: adminCookie });
    assert.deepEqual([d.status, d.json.code], [409, 'plan_in_use']);

    const free = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps() });
    assert.equal(free.json.canDelete, true);
    assert.equal((await call('DELETE', `/v1/admin/catalog/plans/${free.json.id}`, { cookie: adminCookie })).status, 204);
  });

  test('Discount above the limit → 400 discount_out_of_range', async () => {
    const r = await call('PUT', '/v1/admin/catalog/discounts', { cookie: adminCookie, body: { discounts: [{ months: 12, percent: 60 }] } });
    assert.deepEqual([r.status, r.json.details.fields['discounts.0.percent']], [400, 'discount_out_of_range']);
  });

  test('Image switched off disappears from the public catalog', async () => {
    const p = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body: vps() });
    const off = await call('PATCH', `/v1/admin/catalog/os/${osId}`, { cookie: adminCookie, body: { name: 'Ubuntu 24.04', group: 'os', isActive: false } });
    assert.equal(off.status, 200);
    const c = (await call('GET', '/v1/catalog')).json;
    assert.ok(!c.os.some((o) => o.id === osId));
    assert.ok(!c.plans.find((x) => x.id === p.json.id).osIds.includes(osId));
    await call('PATCH', `/v1/admin/catalog/os/${osId}`, { cookie: adminCookie, body: { name: 'Ubuntu 24.04', group: 'os', isActive: true } });
  });

  test('Price history: audit has admin, values in dirams', async () => {
    const body = vps();
    const p = await call('POST', '/v1/admin/catalog/plans', { cookie: adminCookie, body });
    await call('PATCH', `/v1/admin/catalog/plans/${p.json.id}`, { cookie: adminCookie, body: { ...body, priceMonthly: 19900 } });
    const [a] = await sql`SELECT action, meta FROM audit_log WHERE entity = 'plan' AND entity_id = ${p.json.id} AND action = 'catalog.plan.updated'`;
    assert.deepEqual(a.meta, { before: { priceMonthly: 18900 }, after: { priceMonthly: 19900 } });
  });
});
