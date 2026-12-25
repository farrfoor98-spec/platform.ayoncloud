// E2E-тесты HTTP API входа на Postgres (база ayon_test).
// Сценарии: openspec/specs/{phone-verification,client-onboarding,client-auth,staff-auth,auth-sessions}/spec.md — названия тестов повторяют названия сценариев.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor, uploadDocument } = require('./_documents.js');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');
const { base32Decode, totpCode, totpStepAt } = require('@ayon/domain');

/** Код следующего 30-секундного шага: код текущего уже принят при подключении, повтор не проходит (change add-2fa). */
const nextCode = (secret) => totpCode(base32Decode(secret), totpStepAt(new Date()) + 1);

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
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev', STORAGE_PROVIDER: 'disk', STORAGE_DIR: require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-docs-')),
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

/** Слепой индекс телефона — как его считает core/repository. */
const phoneHash = (phone) => { const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto'); return new FieldCrypto(keysFromEnv()).blindIndex(phone); };

/** Запрос к API. cookie — строка «имя=значение»; csrf по умолчанию включён, как в @ayon/sdk. */
async function call(method, path, { body, cookie, bearer, csrf = true, headers = {} } = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (csrf) h['x-requested-with'] = 'ayon';
  if (cookie) h.cookie = cookie;
  if (bearer) h.authorization = `Bearer ${bearer}`;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, setCookie, cookie: setCookie[0]?.split(';')[0] };
}

const randomPhone = () => '+99291' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `e${randomBytes(6).toString('hex')}@example.tj`;
const PASSWORD = 'correct-horse-battery';
const person = { passportNumber: 'A07654321', issuedAt: '2019-03-01', birthDate: '1991-02-03' };

async function registerClient(over = {}) {
  const phone = over.phone ?? randomPhone();
  const email = over.email ?? randomEmail();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'person', fullName: 'Алишер Рахимов', email, password: PASSWORD, acceptTerms: true, person, documents: await documentsFor(base, over.body?.kind ?? 'person', { phone, registrationToken: v.json.token }), ...over.body } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { phone, email, cookie: r.cookie };
}

describe('phone-verification', () => {
  test('Foreign number', async () => {
    const r = await call('POST', '/v1/auth/otp/request', { body: { phone: '+7 916 123 45 67', purpose: 'register' } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'phone_invalid');
  });
  test('Code requested, then Resend too early', async () => {
    const phone = randomPhone().replace('+992', '+992 ');
    assert.equal((await call('POST', '/v1/auth/otp/request', { body: { phone, purpose: 'register' } })).status, 202);
    const again = await call('POST', '/v1/auth/otp/request', { body: { phone, purpose: 'register' } });
    assert.equal(again.status, 429);
    assert.equal(again.json.code, 'otp_resend_wait');
    assert.ok(again.json.details.retryAfter > 170);
  });
  test('Wrong code', async () => {
    const phone = randomPhone();
    await call('POST', '/v1/auth/otp/request', { body: { phone, purpose: 'register' } });
    const [{ code_hash }] = await sql`SELECT code_hash FROM otp_challenges WHERE phone_hash = ${phoneHash(phone)}`;
    assert.ok(code_hash);
    // Код случайный: «123499» совпадёт с вероятностью 1e-6 — тогда тест просто повторить.
    const r = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '123499' } });
    assert.deepEqual([r.status, r.json.code], [400, 'otp_invalid']);
  });
  test('Developer registers any number', async () => {
    const r = await call('POST', '/v1/auth/otp/verify', { body: { phone: randomPhone(), purpose: 'register', code: '000000' } });
    assert.equal(r.status, 200);
    assert.ok(r.json.token);
  });
  test('Test code enabled in production config', async () => {
    const { createApi } = require('../dist/main.js');
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try { await assert.rejects(createApi(), /AUTH_DEV_OTP_CODE/); } finally { process.env.NODE_ENV = prev; }
  });
});

describe('client-onboarding', () => {
  test('Number already registered', async () => {
    const { phone } = await registerClient();
    const r = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'phone_registered');
  });
  test('Field errors: missing passport, under 18, short password, offer not accepted, invalid email', async () => {
    const phone = randomPhone();
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'person', fullName: 'А', email: 'ivanov@', password: '12345678', acceptTerms: false, person: { ...person, passportNumber: '', birthDate: '2015-01-01' } } });
    assert.equal(r.status, 400);
    assert.deepEqual(r.json.details.fields, { email: 'email_invalid', password: 'password_too_short', acceptTerms: 'terms_required', 'person.passportNumber': 'field_required', 'person.birthDate': 'underage', 'documents.passportFront': 'document_required', 'documents.passportBack': 'document_required' });
  });
  test('Wrong tax id', async () => {
    const phone = randomPhone();
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'company', fullName: 'Контакт', email: randomEmail(), password: PASSWORD, acceptTerms: true, company: { name: 'ООО', taxId: '12345', legalAddress: 'Душанбе' } } });
    assert.equal(r.json.details.fields['company.taxId'], 'tax_id_invalid');
  });
  test('Company registers', async () => {
    const { cookie } = await registerClient({ body: { kind: 'company', person: undefined, company: { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'г. Душанбе, ул. Рудаки, 10' } } });
    const me = await call('GET', '/v1/auth/me', { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.accounts[0].kind, 'company');
    assert.equal(me.json.accounts[0].name, 'ООО «Памир Трейд»');
    assert.equal(me.json.accounts[0].memberRole, 'owner');
    assert.equal(me.json.totpEnabled, false);
  });
  test('Email already used', async () => {
    const email = randomEmail();
    await registerClient({ email });
    const phone = randomPhone();
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'person', fullName: 'Б', email: email.toUpperCase(), password: PASSWORD, acceptTerms: true, person, documents: await documentsFor(base, 'person', { phone, registrationToken: v.json.token }) } });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'email_taken');
  });
  test('Passport number: wrong format rejected, digits accepted, Cyrillic letter normalized', async () => {
    const phone = randomPhone();
    const { json: { token } } = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: token, phone, kind: 'person', fullName: 'Е', email: randomEmail(), password: PASSWORD, acceptTerms: true, person: { ...person, passportNumber: 'A9874532' }, documents: await documentsFor(base, 'person', { phone, registrationToken: token }) } });
    assert.deepEqual([r.status, r.json.details.fields], [400, { 'person.passportNumber': 'passport_number_invalid' }]);
    for (const [typed, saved] of [['012345678', '012345678'], ['а 01234567', 'A01234567']]) {
      const { cookie } = await registerClient({ body: { person: { ...person, passportNumber: typed } } });
      const me = await call('GET', '/v1/auth/me', { cookie });
      assert.equal((await call('GET', `/v1/accounts/${me.json.accounts[0].id}/identity`, { cookie })).json.passportNumber, saved);
    }
  });
  test('Missing passport photo / Missing certificate', async () => {
    const phone = randomPhone();
    const { json: { token } } = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const front = await uploadDocument(base, { slot: 'passport_front', phone, registrationToken: token });
    const common = { registrationToken: token, phone, fullName: 'Д', email: randomEmail(), password: PASSWORD, acceptTerms: true };
    const p = await call('POST', '/v1/auth/register', { body: { ...common, kind: 'person', person, documents: { passportFront: front.json.id } } });
    assert.deepEqual([p.status, p.json.details.fields], [400, { 'documents.passportBack': 'document_required' }]);
    const c = await call('POST', '/v1/auth/register', { body: { ...common, kind: 'company', company: { name: 'ООО', taxId: '020012345', legalAddress: 'Душанбе' } } });
    assert.deepEqual([c.status, c.json.details.fields], [400, { 'documents.companyCertificate': 'document_required' }]);
  });
  test('Double submit', async () => {
    const phone = randomPhone();
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const body = { registrationToken: v.json.token, phone, kind: 'person', fullName: 'В', email: randomEmail(), password: PASSWORD, acceptTerms: true, person, documents: await documentsFor(base, 'person', { phone, registrationToken: v.json.token }) };
    const [a, b] = await Promise.all([call('POST', '/v1/auth/register', { body }), call('POST', '/v1/auth/register', { body })]);
    assert.deepEqual([a.status, b.status].sort(), [201, 410]);
  });
  test('Registration form left open too long', async () => {
    const phone = randomPhone();
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
    const documents = await documentsFor(base, 'person', { phone, registrationToken: v.json.token });
    await sql`UPDATE otp_challenges SET token_expires_at = now() - interval '1 minute' WHERE verified_at IS NOT NULL AND consumed_at IS NULL AND created_at > now() - interval '1 minute'`;
    const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'person', fullName: 'Г', email: randomEmail(), password: PASSWORD, acceptTerms: true, person, documents } });
    assert.equal(r.status, 410);
    assert.equal(r.json.code, 'registration_expired');
  });
  test('Client skips 2FA / enables 2FA', async () => {
    const { cookie } = await registerClient();
    const s = await call('POST', '/v1/auth/totp/setup', { cookie });
    assert.equal(s.status, 200);
    assert.match(s.json.otpauthUrl, /^otpauth:\/\/totp\//);
    const confirmed = await call('POST', '/v1/auth/totp/confirm', { cookie, body: { code: authenticator.generate(s.json.secret) } });
    assert.deepEqual([confirmed.status, confirmed.json.backupCodes.length], [200, 10]);
    assert.equal((await call('GET', '/v1/auth/me', { cookie })).json.totpEnabled, true);
  });
});

describe('client-auth', () => {
  test('Login by phone / by email / wrong password / unknown login', async () => {
    const { phone, email } = await registerClient();
    const byPhone = await call('POST', '/v1/auth/login', { body: { login: phone.replace('+992', '+992 '), password: PASSWORD } });
    assert.equal(byPhone.json.status, 'logged_in');
    const byEmail = await call('POST', '/v1/auth/login', { body: { login: email.toUpperCase(), password: PASSWORD } });
    assert.equal(byEmail.json.status, 'logged_in');
    const wrong = await call('POST', '/v1/auth/login', { body: { login: phone, password: 'wrong-password-1' } });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.code, 'invalid_credentials');
    const unknown = await call('POST', '/v1/auth/login', { body: { login: randomEmail(), password: PASSWORD } });
    assert.deepEqual([unknown.status, unknown.json.code], [401, 'invalid_credentials']);
  });
  test('Too many attempts', async () => {
    const { email } = await registerClient();
    for (let i = 0; i < 5; i++) await call('POST', '/v1/auth/login', { body: { login: email, password: 'wrong-password-1' } });
    const r = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
    assert.deepEqual([r.status, r.json.code], [423, 'login_locked']);
  });
  test('Remember device sets a persistent cookie; otherwise a browser-session cookie', async () => {
    const { email } = await registerClient();
    const rem = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD, remember: true } });
    assert.match(rem.setCookie[0], /Max-Age=/);
    assert.match(rem.setCookie[0], /HttpOnly/);
    const once = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
    assert.doesNotMatch(once.setCookie[0], /Max-Age=/);
  });
  test('2FA enabled / Wrong app code', async () => {
    const { email, cookie } = await registerClient();
    const s = await call('POST', '/v1/auth/totp/setup', { cookie });
    await call('POST', '/v1/auth/totp/confirm', { cookie, body: { code: authenticator.generate(s.json.secret) } });
    const step1 = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
    assert.equal(step1.json.status, 'totp');
    assert.equal(step1.setCookie.length, 0, 'no session before app code');
    const bad = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: step1.json.mfaToken, code: '000000' === authenticator.generate(s.json.secret) ? '111111' : '000000' } });
    assert.deepEqual([bad.status, bad.json.code], [401, 'totp_invalid']);
    const step1b = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
    const ok = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: step1b.json.mfaToken, code: nextCode(s.json.secret) } });
    assert.equal(ok.json.status, 'logged_in');
    assert.ok(ok.cookie.startsWith('ayon_sid='));
  });
  test('Disable without code', async () => {
    const { cookie } = await registerClient();
    const s = await call('POST', '/v1/auth/totp/setup', { cookie });
    await call('POST', '/v1/auth/totp/confirm', { cookie, body: { code: authenticator.generate(s.json.secret) } });
    const r = await call('POST', '/v1/auth/totp/disable', { cookie, body: { code: '' } });
    assert.deepEqual([r.status, r.json.code], [400, 'totp_invalid']);
  });
  test('Reset password / Reset with 2FA', async () => {
    const { phone, email, cookie } = await registerClient();
    const s = await call('POST', '/v1/auth/totp/setup', { cookie });
    await call('POST', '/v1/auth/totp/confirm', { cookie, body: { code: authenticator.generate(s.json.secret) } });
    const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'reset', code: '000000' } });
    assert.equal((await call('POST', '/v1/auth/password/reset', { body: { resetToken: v.json.token, phone, newPassword: 'a-brand-new-password' } })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie })).status, 401, 'old sessions are closed');
    assert.equal((await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } })).status, 401);
    const r = await call('POST', '/v1/auth/login', { body: { login: email, password: 'a-brand-new-password' } });
    assert.equal(r.json.status, 'totp');
  });
  test('Unknown number on reset', async () => {
    const phone = randomPhone();
    assert.equal((await call('POST', '/v1/auth/otp/request', { body: { phone, purpose: 'reset' } })).status, 202);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM otp_challenges WHERE phone_hash = ${phoneHash(phone)}`;
    assert.equal(n, 0);
  });
  test('Wrong current password', async () => {
    const { cookie } = await registerClient();
    const r = await call('POST', '/v1/auth/password/change', { cookie, body: { currentPassword: 'nope-nope-nope', newPassword: 'another-good-password' } });
    assert.deepEqual([r.status, r.json.code], [400, 'password_wrong']);
  });
});

/** Полный вход сотрудника: временный пароль → новый пароль → подключение TOTP → сессия. */
async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  assert.equal(l.json.next, 'change_password', JSON.stringify(l.json));
  const p = await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  assert.equal(p.json.next, 'enroll');
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return { cookie: t.cookie, secret: e.json.secret, password: tempPassword + '-own' };
}

describe('staff-auth and auth-sessions', () => {
  let admin;
  before(async () => {
    // Первый администратор — как из task/seed; остальных администраторов тестовой базы блокируем, чтобы проверить «последнего».
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Админ', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    await sql`UPDATE users SET blocked_at = now() WHERE role = 'admin' AND email <> ${email}`;
    admin = { email, ...(await staffFirstLogin(email, 'temporary-admin-1')) };
  });

  test('Successful login (second time: password + app code)', async () => {
    const l = await call('POST', '/v1/admin/auth/login', { body: { email: admin.email, password: admin.password } });
    assert.equal(l.json.next, 'totp');
    const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: nextCode(admin.secret) } });
    assert.ok(t.cookie.startsWith('ayon_staff_sid='));
  });
  test('Wrong password / Unknown email', async () => {
    const a = await call('POST', '/v1/admin/auth/login', { body: { email: admin.email, password: 'wrong-password-x' } });
    const b = await call('POST', '/v1/admin/auth/login', { body: { email: randomEmail(), password: 'wrong-password-x' } });
    assert.deepEqual([a.status, a.json.code], [401, 'staff_invalid_credentials']);
    assert.deepEqual([b.status, b.json.code], [401, 'staff_invalid_credentials']);
    const [row] = await sql`SELECT action, meta FROM audit_log WHERE action = 'auth.login.failed' ORDER BY created_at DESC LIMIT 1`;
    assert.ok(row.meta.ip, 'Failed login recorded with IP');
  });
  test('Admin creates engineer; Engineer tries to create staff; Short password', async () => {
    const email = randomEmail();
    const short = await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Инж', email, role: 'engineer', tempPassword: 'short123' } });
    assert.deepEqual([short.status, short.json.code], [400, 'password_too_short']);
    const c = await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Инженер Каримов', email, role: 'engineer', tempPassword: 'temporary-eng-01' } });
    assert.equal(c.status, 201);
    const eng = await staffFirstLogin(email, 'temporary-eng-01');
    const forbidden = await call('POST', '/v1/admin/staff', { cookie: eng.cookie, body: { fullName: 'X', email: randomEmail(), role: 'admin', tempPassword: 'temporary-eng-02' } });
    assert.deepEqual([forbidden.status, forbidden.json.code], [403, 'forbidden']);
    // Block staff: сессии закрываются, вход — staff_blocked
    assert.equal((await call('POST', `/v1/admin/users/${c.json.id}/block`, { cookie: admin.cookie })).status, 204);
    assert.equal((await call('GET', '/v1/admin/auth/me', { cookie: eng.cookie })).status, 401);
    const again = await call('POST', '/v1/admin/auth/login', { body: { email, password: eng.password } });
    assert.deepEqual([again.status, again.json.code], [403, 'staff_blocked']);
  });
  test('Staff in client cabinet', async () => {
    const r = await call('POST', '/v1/auth/login', { body: { login: admin.email, password: admin.password } });
    assert.deepEqual([r.status, r.json.code], [401, 'invalid_credentials']);
  });
  test('Last administrator', async () => {
    const me = await call('GET', '/v1/admin/auth/me', { cookie: admin.cookie });
    const r = await call('POST', `/v1/admin/users/${me.json.id}/block`, { cookie: admin.cookie });
    assert.deepEqual([r.status, r.json.code], [409, 'last_admin']);
    const role = await call('POST', `/v1/admin/staff/${me.json.id}/role`, { cookie: admin.cookie, body: { role: 'engineer' } });
    assert.deepEqual([role.status, role.json.code], [409, 'last_admin']);
  });
  /** «Клиенты» (change add-admin-clients): аккаунт по телефону и его единственный участник. */
  async function findClient(staffCookie, phone) {
    const [acc] = (await call('GET', `/v1/admin/accounts?q=${encodeURIComponent(phone)}`, { cookie: staffCookie })).json;
    const card = (await call('GET', `/v1/admin/accounts/${acc.id}`, { cookie: staffCookie })).json;
    return { accountId: acc.id, card, member: card.members[0] };
  }
  test('Reset TOTP of a client (Lost authenticator) and audit', async () => {
    const { phone, email, cookie } = await registerClient();
    const s = await call('POST', '/v1/auth/totp/setup', { cookie });
    await call('POST', '/v1/auth/totp/confirm', { cookie, body: { code: authenticator.generate(s.json.secret) } });
    const { accountId, member: found } = await findClient(admin.cookie, phone);
    assert.equal(found.email, email);
    const full = await call('POST', `/v1/admin/accounts/${accountId}/reveal`, { cookie: admin.cookie, body: { field: 'phone', userId: found.id } });
    assert.equal(full.json.phone.replace(/ /g, ''), phone);
    assert.equal((await call('POST', `/v1/admin/users/${found.id}/reset-totp`, { cookie: admin.cookie, body: { reason: 'Проверен паспорт в офисе' } })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie })).status, 401, 'client sessions closed');
    assert.equal((await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } })).json.status, 'logged_in');
    const [a] = await sql`SELECT 1 FROM audit_log WHERE action = 'user.totp.reset' AND entity_id = ${found.id}`;
    assert.ok(a);
  });
  test('Engineer opens client card: no passport', async () => {
    const email = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Инженер 2', email, role: 'engineer', tempPassword: 'temporary-eng-03' } });
    const eng = await staffFirstLogin(email, 'temporary-eng-03');
    const { phone, cookie } = await registerClient();
    const { accountId, card } = await findClient(eng.cookie, phone);
    assert.ok(!JSON.stringify(card).includes(person.passportNumber));
    assert.equal((await call('GET', `/v1/admin/accounts/${accountId}/identity`, { cookie: eng.cookie })).status, 403);
    assert.equal((await call('GET', `/v1/admin/accounts/${accountId}/identity`, { cookie: admin.cookie })).json.passportNumber, person.passportNumber);
    assert.equal((await call('GET', `/v1/accounts/${accountId}/identity`, { cookie })).json.passportNumber, person.passportNumber);
  });
  test('Blocked client / Blocked during session', async () => {
    const { phone, email, cookie } = await registerClient();
    const { member: found } = await findClient(admin.cookie, phone);
    assert.equal((await call('POST', `/v1/admin/users/${found.id}/block`, { cookie: admin.cookie })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie })).status, 401);
    const r = await call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
    assert.deepEqual([r.status, r.json.code], [403, 'user_blocked']);
  });
  test('Wrong TOTP code / Too many attempts (staff)', async () => {
    const email = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Бухгалтер', email, role: 'accountant', tempPassword: 'temporary-acc-01' } });
    const acc = await staffFirstLogin(email, 'temporary-acc-01');
    const wrong = authenticator.generate(acc.secret) === '000000' ? '111111' : '000000';
    const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: acc.password } });
    const bad = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: wrong } });
    assert.deepEqual([bad.status, bad.json.code], [401, 'totp_invalid']);
    for (let i = 0; i < 5; i++) await call('POST', '/v1/admin/auth/login', { body: { email, password: 'wrong-password-x' } });
    const locked = await call('POST', '/v1/admin/auth/login', { body: { email, password: acc.password } });
    assert.deepEqual([locked.status, locked.json.code], [423, 'login_locked']);
  });
  test('Reset TOTP (staff): next login enrolls again', async () => {
    const email = randomEmail();
    const c = await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Инженер 3', email, role: 'engineer', tempPassword: 'temporary-eng-04' } });
    const eng = await staffFirstLogin(email, 'temporary-eng-04');
    const before = (await sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'user.totp.reset' AND entity_id = ${c.json.id}`)[0].n;
    assert.equal((await call('POST', `/v1/admin/users/${c.json.id}/reset-totp`, { cookie: admin.cookie, body: { reason: 'Потерял телефон, проверен лично' } })).status, 204);
    assert.equal((await call('GET', '/v1/admin/auth/me', { cookie: eng.cookie })).status, 401, 'sessions closed');
    const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: eng.password } });
    assert.equal(l.json.next, 'enroll');
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'user.totp.reset' AND entity_id = ${c.json.id}`;
    assert.equal(n, before + 1);
  });
  test('Staff reopens enroll: QR scanned on the first attempt still works', async () => {
    const email = randomEmail();
    await call('POST', '/v1/admin/staff', { cookie: admin.cookie, body: { fullName: 'Инженер 4', email, role: 'engineer', tempPassword: 'temporary-eng-05' } });
    const l1 = await call('POST', '/v1/admin/auth/login', { body: { email, password: 'temporary-eng-05' } });
    await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l1.json.mfaToken, newPassword: 'temporary-eng-05-own' } });
    const scanned = (await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l1.json.mfaToken } })).json.secret;
    // Перезагрузил страницу и вошёл снова — экран подключения открылся ещё раз.
    const l2 = await call('POST', '/v1/admin/auth/login', { body: { email, password: 'temporary-eng-05-own' } });
    assert.equal(l2.json.next, 'enroll');
    const again = (await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l2.json.mfaToken } })).json.secret;
    assert.equal(again, scanned);
    const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l2.json.mfaToken, code: authenticator.generate(scanned) } });
    assert.equal(t.json.status, 'logged_in');
  });
  test('Client calls admin route', async () => {
    const { cookie } = await registerClient();
    const r = await call('GET', '/v1/admin/staff', { cookie });
    assert.deepEqual([r.status, r.json.code], [403, 'forbidden']);
  });
});

describe('auth-sessions', () => {
  test('Anonymous request', async () => {
    const r = await call('GET', '/v1/auth/me');
    assert.deepEqual([r.status, r.json.code], [401, 'unauthenticated']);
  });
  test('Logout then reuse token', async () => {
    const { cookie } = await registerClient();
    assert.equal((await call('POST', '/v1/auth/logout', { cookie })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie })).status, 401);
  });
  test('Mutating request with cookie but without X-Requested-With is refused (CSRF)', async () => {
    const { cookie } = await registerClient();
    const r = await call('POST', '/v1/auth/totp/setup', { cookie, csrf: false });
    assert.equal(r.status, 403);
  });
  test("Another client's account", async () => {
    const a = await registerClient();
    const b = await registerClient();
    const bAcc = (await call('GET', '/v1/auth/me', { cookie: b.cookie })).json.accounts[0].id;
    const r = await call('GET', `/v1/accounts/${bAcc}/identity`, { cookie: a.cookie });
    assert.deepEqual([r.status, r.json.code], [404, 'not_found']);
    const h = await call('GET', '/v1/auth/me', { cookie: a.cookie, headers: { 'x-account-id': bAcc } });
    assert.equal(h.status, 404);
  });
  test('Session token is stored only as hash', async () => {
    const { cookie } = await registerClient();
    const token = cookie.split('=')[1];
    const rows = await sql`SELECT 1 FROM sessions WHERE token_hash = ${token}`;
    assert.equal(rows.length, 0);
  });
});
