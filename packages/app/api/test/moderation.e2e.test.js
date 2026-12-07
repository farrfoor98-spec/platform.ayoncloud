// E2E-тесты модерации аккаунтов на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-auth/specs/account-moderation/spec.md (+ «Admin creates moderator» из staff-auth).
// Маршрутов заказа ещё нет (change add-phase1-order-flow), поэтому «Ordering requires approval» проверяется
// на пробном маршруте с теми же декораторами, что получит создание заказа: @Client() @ApprovedAccount().
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;

/** Пробный «заказ»: AppModule + один маршрут с @Client() @ApprovedAccount(). */
function probeModule() {
  const { Controller, Module, Post, HttpCode } = require('@nestjs/common');
  const { AppModule } = require('../dist/index.js');
  const { Client, ApprovedAccount } = require('../dist/modules/auth/auth.guard.js');
  class OrderProbe { create() { return { ok: true }; } }
  Reflect.decorate([Post('orders'), HttpCode(201), Client(), ApprovedAccount()], OrderProbe.prototype, 'create', Object.getOwnPropertyDescriptor(OrderProbe.prototype, 'create'));
  Controller('v1/probe')(OrderProbe);
  class ProbeModule {}
  Module({ imports: [AppModule], controllers: [OrderProbe] })(ProbeModule);
  return ProbeModule;
}

before(async () => {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = 'ayon_test'`;
  if (!exists) await admin.unsafe('CREATE DATABASE "ayon_test"');
  await admin.end();
  const m = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(m), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  // Аккаунты прошлых прогонов зашифрованы другими случайными ключами — убираем их из очереди.
  await m`UPDATE accounts SET review_status = 'approved' WHERE review_status = 'pending'`;
  await m.end();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev',
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const { createApi } = require('../dist/main.js');
  app = await createApi(probeModule());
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

const randomPhone = () => '+99292' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `m${randomBytes(6).toString('hex')}@example.tj`;
const PASSWORD = 'correct-horse-battery';
const company = { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе, Рудаки 1' };
const person = { passportNumber: 'A7654321', issuedBy: 'ОВД Сино', issuedAt: '2019-03-01', birthDate: '1991-02-03' };

async function registerClient(kind = 'company') {
  const phone = randomPhone();
  const email = randomEmail();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind, fullName: 'Алишер Рахимов', email, password: PASSWORD, acceptTerms: true, ...(kind === 'company' ? { company } : { person }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const me = await call('GET', '/v1/auth/me', { cookie: r.cookie });
  return { phone, email, cookie: r.cookie, accountId: me.json.accounts[0].id };
}

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return { cookie: t.cookie };
}

describe('account-moderation', () => {
  let adminCookie, moderator, engineer;
  before(async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Админ', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    adminCookie = (await staffFirstLogin(email, 'temporary-admin-1')).cookie;
    const mEmail = randomEmail();
    const c = await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName: 'Модератор Саидова', email: mEmail, role: 'moderator', tempPassword: 'temporary-mod-01' } });
    assert.equal(c.status, 201, JSON.stringify(c.json));
    moderator = await staffFirstLogin(mEmail, 'temporary-mod-01');
    const eEmail = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName: 'Инженер', email: eEmail, role: 'engineer', tempPassword: 'temporary-eng-01' } });
    engineer = await staffFirstLogin(eEmail, 'temporary-eng-01');
  });

  test('Admin creates moderator: moderator signs in, sees the queue, not staff', async () => {
    const me = await call('GET', '/v1/admin/auth/me', { cookie: moderator.cookie });
    assert.equal(me.json.role, 'moderator');
    assert.equal((await call('GET', '/v1/admin/reviews', { cookie: moderator.cookie })).status, 200);
    assert.equal((await call('GET', '/v1/admin/staff', { cookie: moderator.cookie })).status, 403);
  });

  test('Company registers → pending; Pending client logs in; Pending client tries to order', async () => {
    const c = await registerClient();
    const login = await call('POST', '/v1/auth/login', { body: { login: c.phone, password: PASSWORD } });
    assert.equal(login.json.status, 'logged_in');
    const me = await call('GET', '/v1/auth/me', { cookie: login.cookie });
    assert.equal(me.json.accounts[0].reviewStatus, 'pending');
    const q = await call('GET', '/v1/admin/reviews', { cookie: moderator.cookie });
    assert.ok(q.json.some((a) => a.id === c.accountId && a.name === company.name && a.owner.phone === c.phone));
    const order = await call('POST', '/v1/probe/orders', { cookie: login.cookie });
    assert.deepEqual([order.status, order.json.code], [403, 'account_not_approved']);
  });

  test('Moderator opens queue (oldest first); Engineer opens queue', async () => {
    const a = await registerClient();
    const b = await registerClient();
    await sql`UPDATE accounts SET submitted_at = '2020-01-01T11:00:00Z' WHERE id = ${a.accountId}`;
    await sql`UPDATE accounts SET submitted_at = '2020-01-01T10:00:00Z' WHERE id = ${b.accountId}`;
    const ids = (await call('GET', '/v1/admin/reviews', { cookie: moderator.cookie })).json.map((x) => x.id);
    assert.ok(ids.indexOf(b.accountId) < ids.indexOf(a.accountId));
    const eng = await call('GET', '/v1/admin/reviews', { cookie: engineer.cookie });
    assert.deepEqual([eng.status, eng.json.code], [403, 'forbidden']);
    assert.equal((await call('POST', `/v1/admin/reviews/${a.accountId}/approve`, { cookie: engineer.cookie })).status, 403);
  });

  test('Moderator opens private person: passport shown and audited', async () => {
    const c = await registerClient('person');
    const card = await call('GET', `/v1/admin/reviews/${c.accountId}`, { cookie: moderator.cookie });
    assert.equal(card.status, 200);
    assert.equal(card.json.person.passportNumber, person.passportNumber);
    const rows = await sql`SELECT action FROM audit_log WHERE entity_id = ${c.accountId} AND action = 'account.identity.revealed'`;
    assert.equal(rows.length, 1);
  });

  test('Approve; Approved client orders; Two moderators at once', async () => {
    const c = await registerClient();
    assert.equal((await call('POST', `/v1/admin/reviews/${c.accountId}/approve`, { cookie: moderator.cookie })).status, 204);
    const me = await call('GET', '/v1/auth/me', { cookie: c.cookie });
    assert.equal(me.json.accounts[0].reviewStatus, 'approved');
    assert.equal((await call('POST', '/v1/probe/orders', { cookie: c.cookie })).status, 201);
    const second = await call('POST', `/v1/admin/reviews/${c.accountId}/return`, { cookie: adminCookie, body: { comment: 'ИНН не совпадает с названием компании' } });
    assert.deepEqual([second.status, second.json.code], [409, 'review_already_decided']);
    const [row] = await sql`SELECT actor_id FROM audit_log WHERE entity_id = ${c.accountId} AND action = 'account.review.approved'`;
    assert.ok(row.actor_id);
  });

  test('Empty comment; Return with comment (cabinet + SMS); Edit while pending; Wrong tax id on resubmit; Resubmit', async () => {
    const c = await registerClient();
    const fix = { fullName: 'Алишер Рахимов', email: c.email, company: { ...company, taxId: '020099999' } };
    const locked = await call('PUT', '/v1/accounts/current/profile', { cookie: c.cookie, body: fix });
    assert.deepEqual([locked.status, locked.json.code], [409, 'profile_locked']);

    const empty = await call('POST', `/v1/admin/reviews/${c.accountId}/return`, { cookie: moderator.cookie, body: { comment: '' } });
    assert.deepEqual([empty.status, empty.json.code, empty.json.details.fields.comment], [400, 'review_comment_required', 'review_comment_required']);
    assert.equal((await call('POST', `/v1/admin/reviews/${c.accountId}/return`, { cookie: moderator.cookie, body: { comment: 'ИНН не совпадает с названием компании' } })).status, 204);

    const me = await call('GET', '/v1/auth/me', { cookie: c.cookie });
    assert.deepEqual([me.json.accounts[0].reviewStatus, me.json.accounts[0].reviewComment], ['returned', 'ИНН не совпадает с названием компании']);
    const events = await sql`SELECT payload FROM outbox_events WHERE aggregate_id = ${c.accountId} AND kind = 'account-review-returned'`;
    assert.equal(events.length, 1, 'SMS event queued');
    assert.ok(!JSON.stringify(events[0].payload).includes(c.phone.slice(4)), 'phone encrypted in outbox');

    const profile = await call('GET', '/v1/accounts/current/profile', { cookie: c.cookie });
    assert.deepEqual([profile.json.company.taxId, profile.json.reviewStatus], [company.taxId, 'returned']);
    const bad = await call('PUT', '/v1/accounts/current/profile', { cookie: c.cookie, body: { ...fix, company: { ...company, taxId: '12345' } } });
    assert.deepEqual([bad.status, bad.json.details.fields['company.taxId']], [400, 'tax_id_invalid']);
    assert.equal((await call('PUT', '/v1/accounts/current/profile', { cookie: c.cookie, body: fix })).status, 204);
    assert.equal((await call('POST', '/v1/accounts/current/submit', { cookie: c.cookie })).status, 204);

    const after = await call('GET', '/v1/auth/me', { cookie: c.cookie });
    assert.deepEqual([after.json.accounts[0].reviewStatus, after.json.accounts[0].reviewComment], ['pending', null]);
    const q = await call('GET', '/v1/admin/reviews', { cookie: moderator.cookie });
    assert.equal(q.json.find((a) => a.id === c.accountId)?.taxId, '020099999');
    const again = await call('PUT', '/v1/accounts/current/profile', { cookie: c.cookie, body: fix });
    assert.deepEqual([again.status, again.json.code], [409, 'profile_locked']);
    const audit = await sql`SELECT action FROM audit_log WHERE entity_id = ${c.accountId} ORDER BY created_at`;
    assert.deepEqual(audit.map((r) => r.action).filter((a) => a.startsWith('account.review')), ['account.review.returned', 'account.review.resubmitted']);
  });

  test('Client cannot reach moderation routes', async () => {
    const c = await registerClient();
    assert.equal((await call('GET', '/v1/admin/reviews', { cookie: c.cookie })).status, 403);
  });
});
