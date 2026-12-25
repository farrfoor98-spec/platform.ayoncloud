// E2E-тесты «Клиентов» и ограничения аккаунта на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-admin-clients/specs/admin-clients.
require('reflect-metadata');
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { documentsFor } = require('./_documents.js');
const { randomBytes, randomInt } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { authenticator } = require('otplib');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

let app, base, sql;
const storageDir = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-clients-'));

before(async () => {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = 'ayon_test'`;
  if (!exists) await admin.unsafe('CREATE DATABASE "ayon_test"');
  await admin.end();
  const m = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(m), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  await m.end();
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_URL, AUTH_DEV_OTP_CODE: '000000', SMS_PROVIDER: 'dev', REGISTRY_WHOIS_HOST: '', STORAGE_PROVIDER: 'disk', STORAGE_DIR: storageDir, SESSION_SECRET: randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FIELD_INDEX_KEY: randomBytes(32).toString('base64'), AUTH_OTP_KEY: randomBytes(32).toString('base64'),
  });
  const api = require('../dist/index.js');
  app = await api.createApi();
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

async function call(method, path, { body, cookie, account } = {}) {
  const h = { 'content-type': 'application/json', 'x-requested-with': 'ayon' };
  if (cookie) h.cookie = cookie;
  if (account) h['x-account-id'] = account;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, text, cookie: setCookie[0]?.split(';')[0] };
}

const randomPhone = () => '+99293' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `c${randomBytes(6).toString('hex')}@example.tj`;

async function registerClient(name) {
  const phone = randomPhone();
  const taxId = String(randomInt(100_000_000, 999_999_999));
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, purpose: 'register', code: '000000' } });
  const r = await call('POST', '/v1/auth/register', { body: { registrationToken: v.json.token, phone, kind: 'company', fullName: 'Алишер Рахимов', email: randomEmail(), password: 'correct-horse-battery', acceptTerms: true, company: { name, taxId, legalAddress: 'Душанбе, Рудаки 1' }, documents: await documentsFor(base, 'company', { phone, registrationToken: v.json.token }) } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const me = await call('GET', '/v1/auth/me', { cookie: r.cookie });
  const accountId = me.json.accounts[0].id;
  await sql`UPDATE accounts SET review_status = 'approved' WHERE id = ${accountId}`;
  return { cookie: r.cookie, accountId, phone, taxId, userId: me.json.id };
}

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

describe('admin clients', () => {
  const cookies = {};
  let client;
  before(async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Дилноза Каримова', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    cookies.admin = await staffFirstLogin(email, 'temporary-admin-1');
    for (const role of ['engineer', 'accountant', 'moderator']) {
      const e = randomEmail();
      const c = await call('POST', '/v1/admin/staff', { cookie: cookies.admin, body: { fullName: `Сотрудник ${role}`, email: e, role, tempPassword: `temporary-${role}-1` } });
      assert.equal(c.status, 201, JSON.stringify(c.json));
      cookies[role] = await staffFirstLogin(e, `temporary-${role}-1`);
    }
    client = await registerClient(`ООО «Памир Трейд» ${randomBytes(3).toString('hex')}`);
    await sql`UPDATE accounts SET bank_details_encrypted = NULL WHERE id = ${client.accountId}`;
  });

  const digits = (p) => p.slice(4); // 9 цифр без кода страны
  const spaced = (p) => `${p.slice(4, 6)} ${p.slice(6, 9)} ${p.slice(9, 11)} ${p.slice(11)}`;

  test('engineer and moderator never receive the full phone: search, card, member list', async () => {
    for (const role of ['engineer', 'moderator']) {
      const s = await call('GET', `/v1/admin/accounts?q=${encodeURIComponent(spaced(client.phone))}`, { cookie: cookies[role] });
      assert.equal(s.status, 200, s.text);
      assert.ok(s.json.some((a) => a.id === client.accountId), 'found by phone');
      const c = await call('GET', `/v1/admin/accounts/${client.accountId}`, { cookie: cookies[role] });
      assert.equal(c.status, 200, c.text);
      assert.match(c.json.members[0].phoneMasked, /^\+992 \d\d \*\*\* \*\* \d\d$/);
      assert.equal(c.json.hasBankDetails, null);
      for (const r of [s, c]) assert.ok(!r.text.includes(digits(client.phone)) && !r.text.includes(spaced(client.phone)), `${role}: full phone leaked`);
    }
  });

  test('reveal: engineer gets 403 without audit, accountant gets the number with audit', async () => {
    const before = (await sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'client.phone.revealed' AND entity_id = ${client.userId}`)[0].n;
    for (const role of ['engineer', 'moderator']) {
      const r = await call('POST', `/v1/admin/accounts/${client.accountId}/reveal`, { cookie: cookies[role], body: { field: 'phone', userId: client.userId } });
      assert.equal(r.status, 403);
      assert.equal(r.json.code, 'forbidden');
    }
    assert.equal((await sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'client.phone.revealed' AND entity_id = ${client.userId}`)[0].n, before);
    const ok = await call('POST', `/v1/admin/accounts/${client.accountId}/reveal`, { cookie: cookies.accountant, body: { field: 'phone', userId: client.userId } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.phone, `+992 ${spaced(client.phone)}`);
    assert.equal((await sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'client.phone.revealed' AND entity_id = ${client.userId}`)[0].n, before + 1);
    const log = await call('GET', `/v1/admin/accounts/${client.accountId}/audit`, { cookie: cookies.engineer });
    assert.equal(log.json[0].action, 'client.phone.revealed');
    assert.equal(log.json[0].actor, 'Сотрудник accountant');
  });

  test('search by tax id; unknown account → 404 client_not_found', async () => {
    const s = await call('GET', `/v1/admin/accounts?q=${client.taxId}`, { cookie: cookies.engineer });
    assert.deepEqual(s.json.map((a) => a.id), [client.accountId]);
    const c = await call('GET', '/v1/admin/accounts/00000000-0000-0000-0000-000000000000', { cookie: cookies.engineer });
    assert.equal(c.status, 404);
    assert.equal(c.json.code, 'client_not_found');
  });

  test('restriction: only admin, reason required', async () => {
    const acc = await call('POST', `/v1/admin/accounts/${client.accountId}/block`, { cookie: cookies.accountant, body: { reason: 'Долг 634 сомони' } });
    assert.equal(acc.status, 403);
    const empty = await call('POST', `/v1/admin/accounts/${client.accountId}/block`, { cookie: cookies.admin, body: { reason: '  ' } });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.code, 'restrict_reason_length');
    assert.equal(empty.json.details.fields.reason, 'restrict_reason_length');
  });

  test('restricted account: sign-in stays, banner reason in /me, orders and password reveal → 403 account_blocked, tickets and payment work', async () => {
    const [{ id: invoiceId }] = await sql`INSERT INTO invoices (account_id, kind, status, total) VALUES (${client.accountId}, 'topup', 'open', 63400) RETURNING id`;
    const r = await call('POST', `/v1/admin/accounts/${client.accountId}/block`, { cookie: cookies.admin, body: { reason: 'Долг 634 сомони' } });
    assert.equal(r.status, 204, r.text);
    const me = await call('GET', '/v1/auth/me', { cookie: client.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.accounts[0].blockedReason, 'Долг 634 сомони');
    for (const path of ['/v1/orders/vps', '/v1/orders/dedicated', '/v1/orders/domains', '/v1/services/00000000-0000-0000-0000-000000000000/credentials/reveal']) {
      const x = await call('POST', path, { cookie: client.cookie, body: {} });
      assert.equal(x.status, 403, `${path}: ${x.text}`);
      assert.equal(x.json.code, 'account_blocked', path);
    }
    const t = await call('POST', '/v1/tickets', { cookie: client.cookie, body: { subject: 'Как оплатить долг', text: 'Пришлите реквизиты', attachmentIds: [] } });
    assert.equal(t.status, 201, t.text);
    const inv = await call('GET', `/v1/invoices/${invoiceId}`, { cookie: client.cookie });
    assert.equal(inv.status, 200, inv.text);
    const pay = await call('POST', `/v1/admin/invoices/${invoiceId}/payments`, { cookie: cookies.accountant, body: { amount: 63400, documentNumber: `PP-${randomBytes(3).toString('hex')}` } });
    assert.equal(pay.status, 200, pay.text);
    const list = await call('GET', `/v1/admin/accounts?q=${client.taxId}`, { cookie: cookies.engineer });
    assert.equal(list.json[0].restricted, true);
    const card = await call('GET', `/v1/admin/accounts/${client.accountId}`, { cookie: cookies.engineer });
    assert.equal(card.json.restriction.reason, 'Долг 634 сомони');
    assert.equal(card.json.restriction.by, 'Дилноза Каримова');
  });

  test('another account of the same person is not restricted', async () => {
    const [{ id: otherId }] = await sql`INSERT INTO accounts (kind, name, review_status) VALUES ('person', 'Алишер Рахимов', 'approved') RETURNING id`;
    await sql`INSERT INTO account_members (account_id, user_id, role) VALUES (${otherId}, ${client.userId}, 'owner')`;
    const me = await call('GET', '/v1/auth/me', { cookie: client.cookie });
    assert.equal(me.json.accounts.find((a) => a.id === otherId).blockedReason, null);
    const x = await call('POST', '/v1/orders/vps', { cookie: client.cookie, account: otherId, body: {} });
    assert.notEqual(x.json?.code, 'account_blocked', x.text);
  });

  test('lift restriction: banner gone, ordering no longer refused as blocked, audit records both', async () => {
    const r = await call('POST', `/v1/admin/accounts/${client.accountId}/unblock`, { cookie: cookies.admin });
    assert.equal(r.status, 204);
    const me = await call('GET', '/v1/auth/me', { cookie: client.cookie, account: client.accountId });
    assert.equal(me.json.accounts.find((a) => a.id === client.accountId).blockedReason, null);
    const x = await call('POST', '/v1/orders/vps', { cookie: client.cookie, account: client.accountId, body: {} });
    assert.notEqual(x.json?.code, 'account_blocked', x.text);
    const log = await call('GET', `/v1/admin/accounts/${client.accountId}/audit`, { cookie: cookies.admin });
    const actions = log.json.map((e) => e.action);
    assert.ok(actions.indexOf('account.unrestricted') < actions.indexOf('account.restricted'));
  });

  test('old GET /v1/admin/clients is gone', async () => {
    const r = await call('GET', '/v1/admin/clients?q=1', { cookie: cookies.admin });
    assert.equal(r.status, 404);
  });
});
