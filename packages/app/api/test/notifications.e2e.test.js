// E2E-тесты экрана «Уведомления» на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-notifications/specs/notifications → Admin retries failed notifications.
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');
const { authError } = require('@ayon/dictionary');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;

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

const randomEmail = () => `n${randomBytes(6).toString('hex')}@example.tj`;

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

describe('admin notifications', () => {
  let adminCookie, engineerCookie, adminId, accountName, eventId;
  before(async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    adminId = await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Админ', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    adminCookie = await staffFirstLogin(email, 'temporary-admin-1');
    const eEmail = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName: 'Инженер', email: eEmail, role: 'engineer', tempPassword: 'temporary-eng-01' } });
    engineerCookie = await staffFirstLogin(eEmail, 'temporary-eng-01');
    // неотправленное «Новый счёт»: письмо клиенту не ушло, сообщение в Telegram ушло
    accountName = `ООО Уведомления ${randomBytes(3).toString('hex')}`;
    const [acc] = await sql`INSERT INTO accounts (kind, name) VALUES ('company', ${accountName}) RETURNING id`;
    const [inv] = await sql`INSERT INTO invoices (account_id, kind, total) VALUES (${acc.id}, 'order', 62415) RETURNING id`;
    [{ id: eventId }] = await sql`INSERT INTO outbox_events (kind, aggregate_id, payload, attempts, last_error, dead_at)
      VALUES ('invoice-created', ${inv.id}, '{}', 8, 'email: SMTP 550 на RCPT TO — адрес или вход отклонён почтовым сервером', now()) RETURNING id`;
    await sql`INSERT INTO notification_log (event_id, event_kind, channel, recipient, status) VALUES (${eventId}, 'invoice-created', 'staff_chat', 'staff', 'sent')`;
  });

  test('admin sees the failed notification with account, attempts and reason — no email text', async () => {
    const r = await call('GET', '/v1/admin/notifications/failed', { cookie: adminCookie });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const item = r.json.items.find((i) => i.eventId === eventId);
    assert.ok(item);
    assert.deepEqual([item.kind, item.accountName, item.attempts], ['invoice-created', accountName, 8]);
    assert.match(item.error, /550/);
    assert.deepEqual(Object.keys(item).sort(), ['accountName', 'aggregateId', 'attempts', 'deadAt', 'error', 'eventId', 'kind']);
  });

  test('engineer gets 403 «Недостаточно прав»', async () => {
    for (const [method, path] of [['GET', '/v1/admin/notifications/failed'], ['POST', `/v1/admin/notifications/${eventId}/retry`]]) {
      const r = await call(method, path, { cookie: engineerCookie });
      assert.equal(r.status, 403);
      assert.equal(r.json.code, 'forbidden');
      assert.equal(authError(r.json.code, 'ru'), 'Недостаточно прав');
    }
  });

  test('retry returns the event to the queue; Telegram already sent stays sent; second retry is 404', async () => {
    const r = await call('POST', `/v1/admin/notifications/${eventId}/retry`, { cookie: adminCookie });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const [ev] = await sql`SELECT attempts, dead_at FROM outbox_events WHERE id = ${eventId}`;
    assert.deepEqual([ev.attempts, ev.dead_at], [0, null]);
    const [audit] = await sql`SELECT actor_id FROM audit_log WHERE action = 'notification.retry' AND entity_id = ${eventId}`;
    assert.equal(audit.actor_id, adminId);
    const [log] = await sql`SELECT status FROM notification_log WHERE event_id = ${eventId} AND channel = 'staff_chat'`;
    assert.equal(log.status, 'sent');
    assert.ok(!(await call('GET', '/v1/admin/notifications/failed', { cookie: adminCookie })).json.items.some((i) => i.eventId === eventId));
    const again = await call('POST', `/v1/admin/notifications/${eventId}/retry`, { cookie: adminCookie });
    assert.equal(again.status, 404);
    assert.equal(again.json.code, 'notification_not_found');
    assert.equal(authError(again.json.code, 'ru'), 'Событие не найдено');
  });

  test('unknown event id → 404', async () => {
    const r = await call('POST', `/v1/admin/notifications/${randomUUID()}/retry`, { cookie: adminCookie });
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'notification_not_found');
  });
});
