// E2E-тесты модерации аккаунтов на Postgres (база ayon_test).
// Сценарии: openspec/specs/account-moderation/spec.md (+ «Admin creates moderator» из staff-auth).
// Маршрутов заказа ещё нет (change add-phase1-order-flow), поэтому «Ordering requires approval» проверяется
// на пробном маршруте с теми же декораторами, что получит создание заказа: @Client() @ApprovedAccount().
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor, uploadDocument, JPG } = require('./_documents.js');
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
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev', STORAGE_PROVIDER: 'disk', STORAGE_DIR: require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-docs-')),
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
const person = { passportNumber: 'A07654321', issuedAt: '2019-03-01', birthDate: '1991-02-03' };

async function registerClient(kind = 'company') {
  const phone = randomPhone();
  const email = randomEmail();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind, fullName: 'Алишер Рахимов', email, password: PASSWORD, acceptTerms: true, ...(kind === 'company' ? { company } : { person }), documents: await documentsFor(base, kind, { phone, registrationToken: v.json.token }) } });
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
  let adminCookie, moderator, engineer, accountant;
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
    const aEmail = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName: 'Бухгалтер', email: aEmail, role: 'accountant', tempPassword: 'temporary-acc-01' } });
    accountant = await staffFirstLogin(aEmail, 'temporary-acc-01');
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

  test('Documents: format, size and expired confirmation; phone confirmed again', async () => {
    const phone = randomPhone();
    const verify = async () => (await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } })).json.token;
    const registrationToken = await verify();
    const up = (o) => uploadDocument(base, { slot: 'passport_front', phone, registrationToken, ...o });
    const pdf = await up({ bytes: Buffer.from('%PDF-1.7') });
    assert.deepEqual([pdf.status, pdf.json.code], [422, 'document_photo_type']);
    const exe = await up({ slot: 'company_certificate', bytes: Buffer.from([0x4d, 0x5a, 0x90, 0]), name: 'shahodatnoma.pdf' });
    assert.deepEqual([exe.status, exe.json.code], [422, 'document_type']);
    const big = await up({ bytes: Buffer.alloc(14 * 1024 * 1024, 0xff) });
    assert.deepEqual([big.status, big.json.code], [413, 'document_too_large']);
    const crowd = randomPhone();
    const crowdToken = (await call('POST', '/v1/auth/otp/verify', { body: { phone: crowd, purpose: 'register', code: '000000' } })).json.token;
    const codes = [];
    for (let i = 0; i < 21; i++) codes.push((await up({ phone: crowd, registrationToken: crowdToken })).status);
    assert.deepEqual([codes.filter((x) => x === 201).length, codes.at(-1)], [20, 429]);
    const documents = await documentsFor(base, 'person', { phone, registrationToken });
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    await sql`UPDATE otp_challenges SET token_expires_at = now() - interval '1 minute', consumed_at = now() WHERE phone_hash = ${new FieldCrypto(keysFromEnv()).blindIndex(phone)}`;
    const late = await up({});
    assert.deepEqual([late.status, late.json.code], [410, 'registration_expired']);
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: await verify(), phone, kind: 'person', fullName: 'Алишер Рахимов', email: randomEmail(), password: PASSWORD, acceptTerms: true, person, documents } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
  });

  test('Documents: moderator opens the file (encrypted in storage, audited); engineer, accountant and client get 403', async () => {
    const c = await registerClient('person');
    const card = await call('GET', `/v1/admin/reviews/${c.accountId}`, { cookie: moderator.cookie });
    assert.deepEqual(card.json.documents.map((d) => [d.slot, d.fileName]), [['passport_front', 'passport.jpg'], ['passport_back', 'passport.jpg']]);
    const path = `/v1/admin/accounts/${c.accountId}/documents`;
    const file = (cookie) => fetch(`${base}${path}/${card.json.documents[0].id}/file`, { headers: { cookie } });
    const ok = await file(moderator.cookie);
    assert.deepEqual([ok.status, ok.headers.get('content-type'), ok.headers.get('cache-control')], [200, 'image/jpeg', 'private, no-store']);
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), JPG);
    const [row] = await sql`SELECT storage_key FROM account_documents WHERE id = ${card.json.documents[0].id}`;
    assert.ok(!require('node:fs').readFileSync(join(process.env.STORAGE_DIR, row.storage_key)).includes('ayon test photo'), 'encrypted at rest');
    for (const cookie of [engineer.cookie, accountant.cookie, c.cookie]) {
      assert.equal((await file(cookie)).status, 403);
      assert.equal((await call('GET', path, { cookie })).status, 403);
    }
    const rows = await sql`SELECT meta FROM audit_log WHERE entity_id = ${c.accountId} AND action = 'account.document.revealed'`;
    assert.deepEqual(rows.map((x) => x.meta.slot), ['passport_front']);
  });

  test('Documents: owner opens own file (audited); another client gets 404', async () => {
    const [a, b] = [await registerClient('person'), await registerClient()];
    const doc = (await call('GET', `/v1/accounts/${a.accountId}`, { cookie: a.cookie })).json.documents[0];
    const file = (accountId, cookie) => fetch(`${base}/v1/accounts/${accountId}/documents/${doc.id}/file`, { headers: { cookie } });
    const own = await file(a.accountId, a.cookie);
    assert.deepEqual([own.status, own.headers.get('content-type')], [200, 'image/jpeg']);
    assert.deepEqual(Buffer.from(await own.arrayBuffer()), JPG);
    for (const accountId of [a.accountId, b.accountId]) {
      const r = await file(accountId, b.cookie);
      assert.deepEqual([r.status, (await r.json()).code], [404, 'document_not_found']);
    }
    assert.equal((await file(a.accountId, '')).status, 401);
    await sql`UPDATE account_members SET role = 'member' WHERE account_id = ${a.accountId}`;
    assert.equal((await file(a.accountId, a.cookie)).status, 404);
    const rows = await sql`SELECT meta FROM audit_log WHERE entity_id = ${a.accountId} AND action = 'account.document.revealed'`;
    assert.deepEqual(rows.map((x) => x.meta.slot), ['passport_front']);
  });

  test('Approve without documents → 409', async () => {
    const c = await registerClient();
    await sql`UPDATE account_documents SET account_id = NULL WHERE account_id = ${c.accountId}`;
    const r = await call('POST', `/v1/admin/reviews/${c.accountId}/approve`, { cookie: moderator.cookie });
    assert.deepEqual([r.status, r.json.code], [409, 'review_documents_missing']);
  });

  test('Client cannot reach moderation routes', async () => {
    const c = await registerClient();
    assert.equal((await call('GET', '/v1/admin/reviews', { cookie: c.cookie })).status, 403);
  });
});
