// E2E-тесты услуг и очереди выдачи на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-manual-provisioning/specs/service-provisioning.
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
const live = `p-dyu-${sfx}`;
const osId = `p-ubuntu-${sfx}`;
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
  [{ id: planId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES ('vps', ${'vps-prov-' + sfx}, 'Бизнес', ${sql.json({ cpu: 2, ramGb: 4, diskGb: 80 })}, 20805) RETURNING id`;
  await sql`INSERT INTO plan_regions (plan_id, region_id) VALUES (${planId}, ${live})`;
  await sql`INSERT INTO plan_os_templates (plan_id, os_template_id) VALUES (${planId}, ${osId})`;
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

/** Оформить заказ (сумма — из расчёта сервера) и вернуть ответ оформления. */
async function order(client, hostname = `vps-${randomBytes(3).toString('hex')}`) {
  const choice = { planId, regionId: live, osTemplateId: osId, periodMonths: 1, addonIds: [] };
  const q = await call('POST', '/v1/orders/quote', { cookie: client.cookie, body: choice });
  assert.equal(q.status, 200, JSON.stringify(q.json));
  const r = await call('POST', '/v1/orders/vps', { cookie: client.cookie, body: { ...choice, hostname, expectedTotal: q.json.total, acceptTerms: true } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json;
}

describe('service provisioning', () => {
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

  /** Заказ оплачен бухгалтером; вернуть заказ, услугу и задачу из очереди. */
  async function paidOrder(hostname) {
    const o = await order(client, hostname);
    const p = await call('POST', `/v1/admin/invoices/${o.invoice.id}/payments`, { cookie: accountantCookie, body: { amount: o.invoice.total, documentNumber: `PP-${randomBytes(4).toString('hex')}` } });
    assert.equal(p.json.settled, true, JSON.stringify(p.json));
    const q = await call('GET', '/v1/admin/provisioning-tasks', { cookie: engineerCookie });
    const task = q.json.find((t) => t.order?.number === o.number);
    assert.ok(task, 'paid order is in the queue');
    return { o, task };
  }
  const access = { ipv4: '203.0.113.24', username: 'root', sshPort: 22, password: 'Str0ng-Passw0rd-1' };

  test('paid order: task in the queue with what to build, due 2 hours after payment; client sees progress', async () => {
    const t0 = Date.now();
    const { o, task } = await paidOrder();
    assert.equal(task.plan.name, 'Бизнес');
    assert.equal(task.osName, 'Ubuntu 24.04');
    assert.equal(task.region.name, 'Душанбе');
    assert.equal(task.account.name, 'ООО «Памир Трейд»');
    assert.equal(task.overdue, false);
    const due = new Date(task.dueAt).getTime() - t0;
    assert.ok(due > 119 * 60_000 && due < 121 * 60_000, `due in ~2h, got ${due}`);
    const list = await call('GET', '/v1/services', { cookie: client.cookie });
    const svc = list.json.find((s) => s.id === task.service.id);
    assert.equal(svc.progress.orderNumber, o.number);
    assert.equal(svc.progress.dueAt, task.dueAt);
  });

  test('queue is for engineer and admin only; client and accountant get 403', async () => {
    assert.equal((await call('GET', '/v1/admin/provisioning-tasks', { cookie: adminCookie })).status, 200);
    assert.equal((await call('GET', '/v1/admin/provisioning-tasks', { cookie: accountantCookie })).status, 403);
    assert.equal((await call('GET', '/v1/admin/provisioning-tasks', { cookie: client.cookie })).status, 403);
  });

  test('invalid IP is rejected with a field error and nothing changes', async () => {
    const { task } = await paidOrder();
    const r = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete`, { cookie: engineerCookie, body: { ...access, ipv4: '203.0.113' } });
    assert.equal(r.status, 400);
    assert.ok(r.json.details?.fields?.ipv4 ?? JSON.stringify(r.json).includes('ipv4'), JSON.stringify(r.json));
    const s = await call('GET', `/v1/services/${task.service.id}`, { cookie: client.cookie });
    assert.notEqual(s.json.status, 'active');
  });

  test('engineer issues access: service active, no password anywhere but reveal, reveal audited, second issue 409', async () => {
    const { task } = await paidOrder();
    const done = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete`, { cookie: engineerCookie, body: access });
    assert.equal(done.status, 200, JSON.stringify(done.json));
    assert.equal(done.json.status, 'active');
    assert.equal(JSON.stringify(done.json).includes(access.password), false);

    const q = await call('GET', '/v1/admin/provisioning-tasks', { cookie: engineerCookie });
    assert.equal(q.json.some((t) => t.id === task.id), false, 'task left the queue');

    const s = await call('GET', `/v1/services/${task.service.id}`, { cookie: client.cookie });
    assert.equal(s.json.status, 'active');
    assert.equal(s.json.ipv4, '203.0.113.24');
    assert.deepEqual(s.json.access, { username: 'root', sshPort: 22 });
    assert.deepEqual(s.json.capabilities, [], 'manual provider has no actions');
    assert.equal(JSON.stringify(s.json).includes(access.password), false);
    const list = await call('GET', '/v1/services', { cookie: client.cookie });
    assert.equal(JSON.stringify(list.json).includes(access.password), false);

    const rev = await call('POST', `/v1/services/${task.service.id}/credentials/reveal`, { cookie: client.cookie });
    assert.equal(rev.status, 200);
    assert.equal(rev.json.password, access.password);
    const [a] = await sql`SELECT actor_id FROM audit_log WHERE action = 'service.credentials.revealed' AND entity_id = ${task.service.id}`;
    assert.ok(a.actor_id);
    const [ev] = await sql`SELECT payload FROM outbox_events WHERE kind = 'service-provisioned' AND aggregate_id = ${task.service.id}`;
    assert.ok(ev, 'service-provisioned event');
    assert.equal(JSON.stringify(ev.payload ?? {}).includes(access.password), false);

    const again = await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete`, { cookie: adminCookie, body: { ...access, ipv4: '203.0.113.99' } });
    assert.equal(again.status, 409);
    assert.equal(again.json.code, 'provisioning_task_done');
    const creds = await sql`SELECT count(*)::int AS n FROM service_credentials WHERE service_id = ${task.service.id}`;
    assert.equal(creds[0].n, 1);
  });

  test('another account: service and password are 404', async () => {
    const { task } = await paidOrder();
    assert.equal((await call('GET', `/v1/services/${task.service.id}`, { cookie: other.cookie })).status, 404);
    const rev = await call('POST', `/v1/services/${task.service.id}/credentials/reveal`, { cookie: other.cookie });
    assert.equal(rev.status, 404);
    assert.equal(rev.json.code, 'service_not_found');
    assert.equal((await call('GET', '/v1/services', { cookie: other.cookie })).json.length, 0);
  });

  test('dispatcher runs the same task twice: due date kept; after issue, a rerun changes nothing', async () => {
    const { ProvisioningService } = require('../dist/index.js');
    const prov = app.get(ProvisioningService);
    const { task } = await paidOrder();
    await prov.runTask(task.id);
    await prov.runTask(task.id);
    const [t] = await sql`SELECT state, due_at FROM provisioning_tasks WHERE id = ${task.id}`;
    assert.equal(t.state, 'waiting_human');
    assert.equal(t.due_at.toISOString(), task.dueAt, 'due date is not moved by the dispatcher');
    // add-notifications: «Новая выдача» в Telegram — одно событие, даже если runTask вызван дважды
    const waiting = await sql`SELECT count(*)::int AS n FROM outbox_events WHERE kind = 'provisioning-task-waiting' AND aggregate_id = ${task.id}`;
    assert.equal(waiting[0].n, 1);
    await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete`, { cookie: engineerCookie, body: access });
    await prov.runTask(task.id);
    const [svc] = await sql`SELECT status FROM services WHERE id = ${task.service.id}`;
    assert.equal(svc.status, 'active');
    const creds = await sql`SELECT count(*)::int AS n FROM service_credentials WHERE service_id = ${task.service.id}`;
    assert.equal(creds[0].n, 1);
  });

  test('accountant cannot issue access', async () => {
    const { task } = await paidOrder();
    assert.equal((await call('POST', `/v1/admin/provisioning-tasks/${task.id}/complete`, { cookie: accountantCookie, body: access })).status, 403);
  });
});
