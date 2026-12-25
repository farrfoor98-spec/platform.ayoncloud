// E2E второго фактора на Postgres (база ayon_test). Сценарии: openspec/changes/add-2fa/specs/two-factor.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor } = require('./_documents.js');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { base32Decode, totpCode, totpStepAt } = require('@ayon/domain');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');
const WEBHOOK_SECRET = randomBytes(16).toString('hex');
const PASSWORD = 'correct-horse-battery';
const person = { passportNumber: 'A07654321', issuedAt: '2019-03-01', birthDate: '1991-02-03' };

let app, base, sql, chat;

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
    CLIENT_CHAT_PROVIDER: 'dev', TELEGRAM_BOT_USERNAME: 'cloudayon_bot', TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const { createApi } = require('../dist/main.js');
  app = await createApi();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
  chat = app.get(require('../dist/index.js').PROVIDERS).clientChat;
});
after(async () => {
  const db = app?.get(require('../dist/index.js').DB);
  await app?.close();
  await db?.$client?.end();
  await sql?.end();
});

async function call(method, path, { body, cookie, csrf = true, headers = {} } = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (csrf) h['x-requested-with'] = 'ayon';
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, setCookie, cookie: setCookie[0]?.split(';')[0] };
}
const randomPhone = () => '+99292' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `f${randomBytes(6).toString('hex')}@example.tj`;
const code = (secret, shift = 0) => totpCode(base32Decode(secret), totpStepAt(new Date()) + shift);

async function registerClient() {
  const phone = randomPhone();
  const email = randomEmail();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'person', fullName: 'Алишер Рахимов', email, password: PASSWORD, acceptTerms: true, person, documents: await documentsFor(base, 'person', { phone, registrationToken: v.json.token }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const [u] = await sql`SELECT id FROM users WHERE email = ${email}`;
  return { email, cookie: r.cookie, id: u.id };
}
/** Включить защиту: подтверждение кодом текущего шага → резервные коды. */
async function enableTotp(c) {
  const s = await call('POST', '/v1/auth/totp/setup', { cookie: c.cookie });
  const r = await call('POST', '/v1/auth/totp/confirm', { cookie: c.cookie, body: { code: code(s.json.secret) } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { secret: s.json.secret, backupCodes: r.json.backupCodes };
}
const login = (email) => call('POST', '/v1/auth/login', { body: { login: email, password: PASSWORD } });
const webhook = (body, secret = WEBHOOK_SECRET) => call('POST', '/v1/telegram/webhook', { body, csrf: false, headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {} });
const startUpdate = (token, chatId) => ({ update_id: 1, message: { message_id: 1, text: `/start ${token}`, chat: { id: chatId, type: 'private' } } });
/** Привязать Telegram: ссылка из «Безопасности» → /start <токен> от бота. */
async function linkTelegram(c, chatId) {
  const l = await call('POST', '/v1/auth/telegram/link', { cookie: c.cookie });
  const token = new URL(l.json.url).searchParams.get('start');
  assert.match(l.json.url, /^https:\/\/t\.me\/cloudayon_bot\?start=/);
  assert.equal((await webhook(startUpdate(token, chatId))).status, 200);
  return token;
}
const lastCode = (chatId) => [...chat.sent].reverse().find((m) => m.chatId === String(chatId))?.text.match(/\d{6}/)?.[0];

describe('two-factor', () => {
  test('No session until the right code; the same app code twice is refused', async () => {
    const c = await registerClient();
    const { secret, backupCodes } = await enableTotp(c);
    assert.equal(backupCodes.length, 10);
    const step = await login(c.email);
    assert.deepEqual([step.json.status, step.setCookie.length], ['totp', 0]);
    const ok = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: step.json.mfaToken, code: code(secret, 1) } });
    assert.ok(ok.cookie.startsWith('ayon_sid='));
    const again = await login(c.email);
    const replay = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: again.json.mfaToken, code: code(secret, 1) } });
    assert.deepEqual([replay.status, replay.json.code, replay.setCookie.length], [401, 'totp_invalid', 0]);
    const me = (await call('GET', '/v1/auth/me', { cookie: ok.cookie })).json;
    assert.deepEqual([me.backupCodesLeft, me.telegramLinked], [10, false]);
  });

  test('Backup code opens the cabinet once; a new set replaces the old one', async () => {
    const c = await registerClient();
    const { secret, backupCodes } = await enableTotp(c);
    const s1 = await login(c.email);
    const ok = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: s1.json.mfaToken, code: backupCodes[0].toUpperCase() } });
    assert.equal(ok.json.status, 'logged_in');
    const s2 = await login(c.email);
    const used = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: s2.json.mfaToken, code: backupCodes[0] } });
    assert.deepEqual([used.status, used.json.code], [401, 'backup_code_used']);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: ok.cookie })).json.backupCodesLeft, 9);
    const fresh = await call('POST', '/v1/auth/backup-codes', { cookie: ok.cookie, body: { code: code(secret, 1) } });
    assert.equal(fresh.json.backupCodes.length, 10);
    const s3 = await login(c.email);
    const old = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: s3.json.mfaToken, code: backupCodes[1] } });
    assert.deepEqual([old.status, old.json.code], [401, 'totp_invalid']);
    const s4 = await login(c.email);
    assert.equal((await call('POST', '/v1/auth/login/totp', { body: { mfaToken: s4.json.mfaToken, code: fresh.json.backupCodes[0] } })).json.status, 'logged_in');
  });

  test('Backup codes without two-factor: 409 totp_not_enabled', async () => {
    const c = await registerClient();
    const r = await call('POST', '/v1/auth/backup-codes', { cookie: c.cookie, body: { code: '123456' } });
    assert.deepEqual([r.status, r.json.code], [409, 'totp_not_enabled']);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: c.cookie })).json.backupCodesLeft, null);
  });

  test('Code step after 6 minutes: challenge_expired', async () => {
    const c = await registerClient();
    const { secret } = await enableTotp(c);
    const step = await login(c.email);
    await sql`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = ${c.id} AND kind = 'mfa_pending'`;
    const r = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: step.json.mfaToken, code: code(secret, 1) } });
    assert.deepEqual([r.status, r.json.code], [401, 'challenge_expired']);
  });

  test('Telegram: not linked and unknown login look the same', async () => {
    const c = await registerClient();
    const a = await call('POST', '/v1/auth/telegram/request', { body: { login: c.email } });
    const b = await call('POST', '/v1/auth/telegram/request', { body: { login: randomEmail() } });
    assert.deepEqual([a.status, a.json.code], [400, 'telegram_not_linked']);
    assert.deepEqual([b.status, b.json.code], [400, 'telegram_not_linked']);
  });

  test('Bot accepts only genuine updates', async () => {
    const c = await registerClient();
    const l = await call('POST', '/v1/auth/telegram/link', { cookie: c.cookie });
    const token = new URL(l.json.url).searchParams.get('start');
    assert.equal((await webhook(startUpdate(token, 700001), null)).status, 401);
    assert.equal((await webhook(startUpdate(token, 700001), 'forged-secret')).status, 401);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: c.cookie })).json.telegramLinked, false);
    assert.equal((await webhook({ update_id: 2, message: { text: 'привет', chat: { id: 700001, type: 'private' } } })).status, 200, 'other updates are ignored');
    assert.equal((await webhook(startUpdate(token, 700001))).status, 200);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: c.cookie })).json.telegramLinked, true);
    assert.match(chat.sent.at(-1).text, /Telegram привязан/);
    assert.equal((await webhook(startUpdate(token, 700001))).status, 200);
    assert.match(chat.sent.at(-1).text, /Ссылка устарела/, 'token works once');
    const [row] = await sql`SELECT chat_id_encrypted, chat_id_hash FROM telegram_links WHERE user_id = ${c.id}`;
    assert.ok(!row.chat_id_encrypted.includes('700001') && !row.chat_id_hash.includes('700001'));
  });

  test('Telegram sign-in: code from the bot logs in; resend too soon is 429; unlink', async () => {
    const c = await registerClient();
    await linkTelegram(c, 700002);
    const req = await call('POST', '/v1/auth/telegram/request', { body: { login: c.email } });
    assert.equal(req.status, 200, JSON.stringify(req.json));
    const soon = await call('POST', '/v1/auth/telegram/request', { body: { login: c.email } });
    assert.deepEqual([soon.status, soon.json.code], [429, 'telegram_code_too_soon']);
    const ok = await call('POST', '/v1/auth/telegram/verify', { body: { challengeId: req.json.challengeId, code: lastCode(700002), remember: true } });
    assert.equal(ok.json.status, 'logged_in');
    assert.match(ok.setCookie[0], /Max-Age=/);
    const twice = await call('POST', '/v1/auth/telegram/verify', { body: { challengeId: req.json.challengeId, code: lastCode(700002), remember: false } });
    assert.deepEqual([twice.status, twice.json.code], [401, 'telegram_code_expired']);
    assert.equal((await call('DELETE', '/v1/auth/telegram/link', { cookie: ok.cookie })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: ok.cookie })).json.telegramLinked, false);
  });

  test('Telegram sign-in: five wrong codes close the code', async () => {
    const c = await registerClient();
    await linkTelegram(c, 700003);
    const req = await call('POST', '/v1/auth/telegram/request', { body: { login: c.email } });
    const right = lastCode(700003);
    const wrong = right === '000000' ? '111111' : '000000';
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await call('POST', '/v1/auth/telegram/verify', { body: { challengeId: req.json.challengeId, code: wrong } })).json.code);
    assert.deepEqual(codes.slice(0, 4), Array(4).fill('telegram_code_invalid'));
    assert.ok(['telegram_code_attempts', 'login_locked'].includes(codes[4]), codes[4]);
    const after = await call('POST', '/v1/auth/telegram/verify', { body: { challengeId: req.json.challengeId, code: right } });
    assert.equal(after.status === 401 || after.status === 423, true);
    assert.notEqual(after.json.status, 'logged_in');
  });

  test('Telegram sign-in with the app enabled goes to the code step', async () => {
    const c = await registerClient();
    const { secret } = await enableTotp(c);
    await linkTelegram(c, 700004);
    const req = await call('POST', '/v1/auth/telegram/request', { body: { login: c.email } });
    const v = await call('POST', '/v1/auth/telegram/verify', { body: { challengeId: req.json.challengeId, code: lastCode(700004) } });
    assert.deepEqual([v.json.status, v.setCookie.length], ['totp', 0]);
    const ok = await call('POST', '/v1/auth/login/totp', { body: { mfaToken: v.json.mfaToken, code: code(secret, 1) } });
    assert.equal(ok.json.status, 'logged_in');
  });

  test('Administrator reset requires a reason', async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Админ 2FA', email, role: 'admin', tempPassword: 'temporary-2fa-01', actorId: null });
    await db.$client.end();
    const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: 'temporary-2fa-01' } });
    await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: 'temporary-2fa-01-own' } });
    const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
    const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: code(e.json.secret) } });
    assert.equal(t.json.backupCodes.length, 10, 'staff gets backup codes on first enroll');
    const admin = t.cookie;

    const c = await registerClient();
    await enableTotp(c);
    const empty = await call('POST', `/v1/admin/users/${c.id}/reset-totp`, { cookie: admin, body: { reason: ' ' } });
    assert.deepEqual([empty.status, empty.json.code], [400, 'restrict_reason_length']);
    assert.equal((await call('POST', `/v1/admin/users/${c.id}/reset-totp`, { cookie: admin, body: { reason: 'Проверен паспорт в офисе' } })).status, 204);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: c.cookie })).status, 401, 'sessions closed');
    const [a] = await sql`SELECT meta FROM audit_log WHERE action = 'user.totp.reset' AND entity_id = ${c.id}`;
    assert.equal(a.meta.reason, 'Проверен паспорт в офисе');
    const ev = await sql`SELECT kind FROM outbox_events WHERE aggregate_id = ${c.id} AND kind = 'two-factor-reset'`;
    assert.equal(ev.length, 1);
    assert.equal((await login(c.email)).json.status, 'logged_in', 'password alone after reset');
  });
});
