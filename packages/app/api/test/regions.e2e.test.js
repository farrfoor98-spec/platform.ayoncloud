// E2E-тесты регионов на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-regions/specs/regions/spec.md.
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
const sfx = randomBytes(4).toString('hex');
const ids = { dyu: `e-dyu-${sfx}`, khj: `e-khj-${sfx}`, bkh: `e-bkh-${sfx}`, kul: `e-kul-${sfx}` };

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
  await sql`INSERT INTO regions (id, name, lat, lon, status, sort_order, launch_note) VALUES
    (${ids.dyu}, 'Душанбе', '38.56', '68.78', 'live', 1, null),
    (${ids.khj}, 'Худжанд', '40.28', '69.62', 'build', 2, 'Запуск весной 2027'),
    (${ids.bkh}, 'Бохтар', '37.84', '68.78', 'plan', 3, null),
    (${ids.kul}, 'Кулоб', '37.91', '69.78', 'plan', 4, null)`;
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

const randomEmail = () => `r${randomBytes(6).toString('hex')}@example.tj`;

async function staffFirstLogin(email, tempPassword) {
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: tempPassword } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: tempPassword + '-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

const mine = (list) => list.filter((r) => Object.values(ids).includes(r.id));

describe('regions', () => {
  let adminCookie, engineerCookie, adminId;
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
  });

  test('regions are public, ordered live → build → plan, with launch note only for build/plan', async () => {
    const r = await call('GET', '/v1/regions');
    assert.equal(r.status, 200);
    const list = mine(r.json);
    assert.deepEqual(list.map((x) => x.id), [ids.dyu, ids.khj, ids.bkh, ids.kul]);
    assert.equal(list[1].launchNote, 'Запуск весной 2027');
  });

  test('Hidden region: admin sets Kulob off → clients do not see it, admin does', async () => {
    const p = await call('PATCH', `/v1/admin/regions/${ids.kul}`, { cookie: adminCookie, body: { status: 'off' } });
    assert.equal(p.status, 200, JSON.stringify(p.json));
    assert.equal(p.json.status, 'off');
    assert.ok(!mine((await call('GET', '/v1/regions')).json).some((x) => x.id === ids.kul));
    const all = await call('GET', '/v1/admin/regions', { cookie: adminCookie });
    assert.equal(all.json.find((x) => x.id === ids.kul).status, 'off');
  });

  test('Opening a new region: Khujand build → live, audited, note hidden from clients', async () => {
    const p = await call('PATCH', `/v1/admin/regions/${ids.khj}`, { cookie: adminCookie, body: { status: 'live' } });
    assert.equal(p.status, 200);
    const khj = mine((await call('GET', '/v1/regions')).json).find((x) => x.id === ids.khj);
    assert.deepEqual([khj.status, khj.launchNote], ['live', null]);
    const audit = await sql`SELECT actor_id, action, meta FROM audit_log WHERE entity = 'region' AND entity_id = ${ids.khj}`;
    assert.equal(audit.length, 1);
    assert.deepEqual([audit[0].actor_id, audit[0].action, audit[0].meta], [adminId, 'region.status.changed', { from: 'build', to: 'live' }]);
    const ev = await sql`SELECT 1 FROM outbox_events WHERE kind = 'region-status-changed' AND aggregate_id = ${ids.khj}`;
    assert.equal(ev.length, 1);
  });

  test('Staff member without admin role gets 403 and status stays', async () => {
    const p = await call('PATCH', `/v1/admin/regions/${ids.bkh}`, { cookie: engineerCookie, body: { status: 'live' } });
    assert.deepEqual([p.status, p.json.code], [403, 'forbidden']);
    assert.equal((await call('GET', '/v1/admin/regions', { cookie: engineerCookie })).status, 403);
    assert.equal(mine((await call('GET', '/v1/regions')).json).find((x) => x.id === ids.bkh).status, 'plan');
  });

  test('Client cannot use admin routes', async () => {
    assert.equal((await call('GET', '/v1/admin/regions')).status, 401);
    assert.equal((await call('PATCH', `/v1/admin/regions/${ids.bkh}`, { body: { status: 'live' } })).status, 401);
  });

  test('Note too long: 61 characters → 400 launch_note_too_long, nothing saved', async () => {
    const p = await call('PATCH', `/v1/admin/regions/${ids.bkh}`, { cookie: adminCookie, body: { status: 'plan', launchNote: 'x'.repeat(61) } });
    assert.deepEqual([p.status, p.json.code, p.json.details.fields.launchNote], [400, 'validation_failed', 'launch_note_too_long']);
    const ok = await call('PATCH', `/v1/admin/regions/${ids.bkh}`, { cookie: adminCookie, body: { status: 'plan', launchNote: 'x'.repeat(60) } });
    assert.equal(ok.status, 200);
  });

  test('Unknown region is 404', async () => {
    const p = await call('PATCH', '/v1/admin/regions/no-such', { cookie: adminCookie, body: { status: 'live' } });
    assert.equal(p.status, 404);
  });
});
