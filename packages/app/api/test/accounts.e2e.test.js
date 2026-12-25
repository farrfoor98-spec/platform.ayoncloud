// E2E-тесты профиля, аккаунтов, реквизитов, SSH-ключей и смены почты на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-account-profile/specs/{account-profile,account-moderation,client-auth}.
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor } = require('./_documents.js');
const { randomBytes, generateKeyPairSync } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql, crypto;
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
  const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
  crypto = new FieldCrypto(keysFromEnv());
  const { createApi } = require('../dist/main.js');
  app = await createApi();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
  await sql`INSERT INTO regions (id, name, lat, lon, status) VALUES (${live}, 'Душанбе', '38.56', '68.78', 'live')`;
  await sql`INSERT INTO os_templates (id, name, "group", is_active) VALUES (${osId}, 'Ubuntu 24.04', 'os', true)`;
  [{ id: planId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES ('vps', ${'vps-p-' + sfx}, 'Старт', ${sql.json({ cpu: 1, ramGb: 2, diskGb: 40 })}, 9900) RETURNING id`;
  await sql`INSERT INTO plan_regions (plan_id, region_id) VALUES (${planId}, ${live})`;
  await sql`INSERT INTO plan_os_templates (plan_id, os_template_id) VALUES (${planId}, ${osId})`;
});
after(async () => {
  const db = app?.get(require('../dist/index.js').DB);
  await app?.close();
  await db?.$client?.end();
  await sql?.end();
});

async function call(method, path, { body, cookie, account } = {}) {
  const h = { 'content-type': 'application/json', 'x-requested-with': 'ayon' };
  if (cookie) h.cookie = cookie;
  if (account) h['x-account-id'] = account;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, cookie: setCookie[0]?.split(';')[0] };
}

const randomPhone = () => '+99293' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `p${randomBytes(6).toString('hex')}@example.tj`;
const PASSWORD = 'correct-horse-battery';
const company = { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе, Рудаки 1' };
const bank = { bankName: 'Амонатбонк', bic: '350101626', account: '20202972100000000123' };

async function registerClient({ approved = true } = {}) {
  const phone = randomPhone();
  const email = randomEmail();
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'company', fullName: 'Алишер Рахимов', email, password: PASSWORD, acceptTerms: true, company, documents: await documentsFor(base, 'company', { phone, registrationToken: v.json.token }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const me = await call('GET', '/v1/auth/me', { cookie: r.cookie });
  const accountId = me.json.accounts[0].id;
  if (approved) await sql`UPDATE accounts SET review_status = 'approved' WHERE id = ${accountId}`;
  return { phone, email, cookie: r.cookie, accountId };
}

/** Открытый ключ ed25519 в формате OpenSSH. */
function ed25519Pub(comment = 'user@laptop') {
  const raw = Buffer.from(generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x, 'base64url');
  const str = (b) => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); return Buffer.concat([l, b]); };
  return `ssh-ed25519 ${Buffer.concat([str(Buffer.from('ssh-ed25519')), str(raw)]).toString('base64')} ${comment}`;
}

describe('account-profile', () => {
  test('another client’s account and key → 404 «Не найдено»', async () => {
    const a = await registerClient();
    const b = await registerClient();
    assert.equal((await call('GET', `/v1/accounts/${a.accountId}`, { cookie: b.cookie })).status, 404);
    assert.equal((await call('PATCH', `/v1/accounts/${a.accountId}`, { cookie: b.cookie, body: { bank } })).status, 404);
    assert.equal((await call('GET', '/v1/ssh-keys', { cookie: b.cookie, account: a.accountId })).status, 404);
    const k = await call('POST', '/v1/ssh-keys', { cookie: a.cookie, account: a.accountId, body: { name: 'Ноутбук', publicKey: ed25519Pub() } });
    assert.equal(k.status, 201, JSON.stringify(k.json));
    assert.equal((await call('DELETE', `/v1/ssh-keys/${k.json.id}`, { cookie: b.cookie, account: b.accountId })).status, 404);
    assert.equal((await call('GET', '/v1/ssh-keys', { cookie: a.cookie, account: a.accountId })).json.length, 1);
  });

  test('details changed after invoice: old invoice keeps old address; approved company goes to review and cannot order', async () => {
    const c = await registerClient();
    const o = await call('POST', '/v1/orders/vps', { cookie: c.cookie, body: { planId, regionId: live, osTemplateId: osId, periodMonths: 1, hostname: 'web-01', addonIds: [], expectedTotal: 9900, acceptTerms: true } });
    assert.equal(o.status, 201, JSON.stringify(o.json));
    const p = await call('PATCH', `/v1/accounts/${c.accountId}`, { cookie: c.cookie, body: { company: { legalAddress: 'Худжанд, Ленина 5' } } });
    assert.deepEqual([p.status, p.json.reviewStatus], [200, 'pending']);
    // PDF счёта строится из снимка реквизитов (billing_snapshot), а не из аккаунта.
    const [inv] = await sql`SELECT billing_snapshot FROM invoices WHERE id = ${o.json.invoice.id}`;
    assert.equal(inv.billing_snapshot.legalAddress, 'Душанбе, Рудаки 1');
    const [acc] = await sql`SELECT legal_address FROM accounts WHERE id = ${c.accountId}`;
    assert.equal(acc.legal_address, 'Худжанд, Ленина 5');
    const again = await call('POST', '/v1/orders/vps', { cookie: c.cookie, body: { planId, regionId: live, osTemplateId: osId, periodMonths: 1, hostname: 'web-02', addonIds: [], expectedTotal: 9900, acceptTerms: true } });
    assert.deepEqual([again.status, again.json.code], [403, 'account_not_approved']);
    const locked = await call('PATCH', `/v1/accounts/${c.accountId}`, { cookie: c.cookie, body: { company: { taxId: '020099999' } } });
    assert.deepEqual([locked.status, locked.json.code], [409, 'profile_locked']);
  });

  test('bank details: saved without review, wrong TIN → field error', async () => {
    const c = await registerClient();
    const r = await call('PATCH', `/v1/accounts/${c.accountId}`, { cookie: c.cookie, body: { bank } });
    assert.deepEqual([r.status, r.json.reviewStatus], [200, 'approved']);
    assert.equal((await call('GET', `/v1/accounts/${c.accountId}`, { cookie: c.cookie })).json.bank.account, bank.account);
    const bad = await call('PATCH', `/v1/accounts/${c.accountId}`, { cookie: c.cookie, body: { company: { taxId: '12345' }, bank: { ...bank, bic: '' } } });
    assert.deepEqual([bad.status, bad.json.details.fields['company.taxId'], bad.json.details.fields['bank.bic']], [400, 'tax_id_invalid', 'field_required']);
  });

  test('additional company is pending and appears in the account list', async () => {
    const c = await registerClient();
    const r = await call('POST', '/v1/accounts', { cookie: c.cookie, body: { name: 'ООО «Хатлон Агро»', taxId: '030012345', legalAddress: 'Бохтар', documents: await documentsFor(base, 'company', { cookie: c.cookie }) } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    const list = await call('GET', '/v1/accounts', { cookie: c.cookie });
    assert.deepEqual(list.json.map((a) => a.reviewStatus), ['approved', 'pending']);
    const k = await call('GET', '/v1/ssh-keys', { cookie: c.cookie, account: r.json.id });
    assert.deepEqual(k.json, []);
    assert.equal((await call('POST', '/v1/accounts', { cookie: c.cookie, body: { ...company, taxId: '12345' } })).json.details.fields.taxId, 'tax_id_invalid');
  });

  test('ssh keys: private key and duplicate are rejected with field codes', async () => {
    const c = await registerClient();
    const priv = await call('POST', '/v1/ssh-keys', { cookie: c.cookie, body: { name: 'x', publicKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----' } });
    assert.deepEqual([priv.status, priv.json.code, priv.json.details.fields.publicKey], [400, 'ssh_key_private', 'ssh_key_private']);
    const key = ed25519Pub();
    assert.equal((await call('POST', '/v1/ssh-keys', { cookie: c.cookie, body: { name: 'Ноутбук', publicKey: key } })).status, 201);
    const dup = await call('POST', '/v1/ssh-keys', { cookie: c.cookie, body: { name: 'Другой', publicKey: key.replace('user@laptop', 'me@pc') } });
    assert.deepEqual([dup.status, dup.json.code, dup.json.details.name], [409, 'ssh_key_duplicate', 'Ноутбук']);
  });

  test('profile: language saved; empty name → field_required', async () => {
    const c = await registerClient();
    assert.equal((await call('PATCH', '/v1/profile', { cookie: c.cookie, body: { locale: 'tg' } })).status, 204);
    const p = await call('GET', '/v1/profile', { cookie: c.cookie });
    assert.deepEqual([p.json.locale, p.json.phone, p.json.pendingEmail], ['tg', c.phone, null]);
    const bad = await call('PATCH', '/v1/profile', { cookie: c.cookie, body: { fullName: '  ' } });
    assert.deepEqual([bad.status, bad.json.details.fields.fullName], [400, 'field_required']);
  });

  test('email change: request → link → sign in with the new address', async () => {
    const c = await registerClient();
    const newEmail = randomEmail();
    const wrong = await call('POST', '/v1/profile/email', { cookie: c.cookie, body: { newEmail, password: 'wrong-password-123' } });
    assert.deepEqual([wrong.status, wrong.json.details.fields.password], [400, 'password_wrong']);
    const r = await call('POST', '/v1/profile/email', { cookie: c.cookie, body: { newEmail, password: PASSWORD } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal((await call('GET', '/v1/profile', { cookie: c.cookie })).json.pendingEmail.newEmail, newEmail);
    // До подтверждения действует старый адрес.
    assert.equal((await call('POST', '/v1/auth/login', { body: { login: c.email, password: PASSWORD } })).status, 200);
    const [row] = await sql`SELECT token_encrypted FROM email_changes WHERE new_email = ${newEmail}`;
    const ok = await call('POST', '/v1/profile/email/confirm', { body: { token: crypto.decrypt(row.token_encrypted) } });
    assert.deepEqual([ok.status, ok.json.email], [200, newEmail]);
    assert.equal((await call('POST', '/v1/auth/login', { body: { login: newEmail, password: PASSWORD } })).status, 200);
    assert.equal((await call('GET', '/v1/auth/me', { cookie: c.cookie })).status, 200); // сессия осталась
    const again = await call('POST', '/v1/profile/email/confirm', { body: { token: crypto.decrypt(row.token_encrypted) } });
    assert.deepEqual([again.status, again.json.code], [400, 'email_change_expired']);
    const taken = await call('POST', '/v1/profile/email', { cookie: c.cookie, body: { newEmail: (await registerClient()).email, password: PASSWORD } });
    assert.deepEqual([taken.status, taken.json.code], [409, 'email_taken']);
  });

  test('password change: fifth wrong current password locks for 15 minutes', async () => {
    const c = await registerClient();
    for (let i = 0; i < 4; i++) {
      const r = await call('POST', '/v1/auth/password/change', { cookie: c.cookie, body: { currentPassword: 'wrong-password-123', newPassword: 'another-long-password' } });
      assert.deepEqual([r.status, r.json.code], [400, 'password_wrong']);
    }
    const fifth = await call('POST', '/v1/auth/password/change', { cookie: c.cookie, body: { currentPassword: 'wrong-password-123', newPassword: 'another-long-password' } });
    assert.deepEqual([fifth.status, fifth.json.code], [423, 'login_locked']);
    const right = await call('POST', '/v1/auth/password/change', { cookie: c.cookie, body: { currentPassword: PASSWORD, newPassword: 'another-long-password' } });
    assert.deepEqual([right.status, right.json.code], [423, 'login_locked']);
    assert.equal((await call('POST', '/v1/auth/login', { body: { login: c.email, password: PASSWORD } })).json.code, 'login_locked');
  });
});
