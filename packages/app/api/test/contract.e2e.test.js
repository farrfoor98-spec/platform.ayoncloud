// E2E-тесты контракта API на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-api-contract/specs/api-contract/spec.md.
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

let app, base;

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
});
after(async () => {
  const db = app?.get(require('../dist/index.js').DB);
  await app?.close();
  await db?.$client?.end();
});

async function call(method, path, { body, cookie } = {}) {
  const h = { 'content-type': 'application/json', 'x-requested-with': 'ayon' };
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, text, json: text ? JSON.parse(text) : undefined, cookie: setCookie[0]?.split(';')[0] };
}

/** Строки журнала API (JSON в stdout), записанные во время fn. */
async function captureLog(fn) {
  const lines = [];
  const write = process.stdout.write;
  process.stdout.write = function (chunk, ...rest) { lines.push(String(chunk)); return write.call(this, chunk, ...rest); };
  try { return { result: await fn(), lines }; } finally { process.stdout.write = write; }
}

/** Записи журнала API среди перехваченного stdout (там же вывод тест-раннера). */
function apiLog(lines) {
  return lines.flatMap((l) => l.split('\n')).flatMap((l) => { try { const j = JSON.parse(l); return j && j.service === 'api' ? [j] : []; } catch { return []; } });
}

async function staffCookie(role) {
  const { UsersRepository } = require('@ayon/repository');
  const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
  const { createDb } = require('@ayon/db');
  const db = createDb(TEST_URL);
  const email = `c${randomBytes(6).toString('hex')}@example.tj`;
  await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Сотрудник', email, role, tempPassword: 'temporary-pass-1', actorId: null });
  await db.$client.end();
  const l = await call('POST', '/v1/admin/auth/login', { body: { email, password: 'temporary-pass-1' } });
  await call('POST', '/v1/admin/auth/password', { body: { mfaToken: l.json.mfaToken, newPassword: 'temporary-pass-1-own' } });
  const e = await call('POST', '/v1/admin/auth/totp/enroll', { body: { mfaToken: l.json.mfaToken } });
  const t = await call('POST', '/v1/admin/auth/totp', { body: { mfaToken: l.json.mfaToken, code: authenticator.generate(e.json.secret) } });
  assert.equal(t.json.status, 'logged_in');
  return t.cookie;
}

describe('api-contract', () => {
  let adminCookie, engineerCookie;
  before(async () => {
    adminCookie = await staffCookie('admin');
    engineerCookie = await staffCookie('engineer');
  });

  test('Every route has a contract or is a service route', () => {
    const { ApiSchemas } = require('@ayon/schema');
    const { ROUTE_KEY } = require('../dist/contract/route.decorator.js');
    const missing = [];
    const keys = [];
    for (const mod of app.container.getModules().values()) {
      for (const wrapper of mod.controllers.values()) {
        const proto = wrapper.metatype.prototype;
        for (const name of Object.getOwnPropertyNames(proto)) {
          const fn = proto[name];
          if (name === 'constructor' || typeof fn !== 'function' || Reflect.getMetadata('path', fn) === undefined) continue;
          const key = Reflect.getMetadata(ROUTE_KEY, fn);
          if (key === undefined) missing.push(`${wrapper.metatype.name}.${name}`);
          else if (key !== null) keys.push(key);
        }
      }
    }
    assert.deepEqual(missing, [], 'routes without @Route or @ServiceRoute');
    assert.equal(new Set(keys).size, keys.length, 'a contract key is used twice');
    assert.deepEqual([...keys].sort(), Object.keys(ApiSchemas).sort());
  });

  test('Field too long', async () => {
    const r = await call('PATCH', '/v1/admin/regions/nowhere', { cookie: adminCookie, body: { status: 'plan', launchNote: 'x'.repeat(61) } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'validation_failed');
    assert.equal(r.json.details.fields.launchNote, 'launch_note_too_long');
  });

  test('Required field missing', async () => {
    const r = await call('POST', '/v1/auth/login', { body: { login: '+992900000000' } });
    assert.equal(r.status, 400);
    assert.equal(r.json.details.fields.password, 'field_required');
  });

  test('Wrong id in the path', async () => {
    const r = await call('GET', '/v1/admin/accounts/abc', { cookie: adminCookie });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'validation_failed');
    assert.ok('id' in r.json.details.fields);
  });

  test('Not signed in', async () => {
    const r = await call('POST', '/v1/auth/password/change', { body: { currentPassword: 1 } });
    assert.equal(r.status, 401);
    assert.equal(r.json.code, 'unauthenticated');
  });

  test('Wrong role', async () => {
    const r = await call('PATCH', '/v1/admin/regions/nowhere', { cookie: engineerCookie, body: { status: 'plan', launchNote: 'x'.repeat(61) } });
    assert.equal(r.status, 403);
  });

  describe('with a broken handler', () => {
    let regions, original;
    before(() => {
      const { RegionsRepository } = require('@ayon/repository');
      regions = app.get(RegionsRepository);
      original = regions.listForClients;
    });
    after(() => { regions.listForClients = original; });

    test('Database error text hidden', async () => {
      regions.listForClients = async () => { throw new Error('db password=hunter2'); };
      const { result: r, lines } = await captureLog(() => call('GET', '/v1/regions'));
      assert.equal(r.status, 500);
      assert.deepEqual(r.json, { code: 'internal', message: 'internal error' });
      assert.ok(!r.text.includes('hunter2'));
      const entry = apiLog(lines).find((l) => l.msg === 'unhandled');
      assert.ok(entry?.stack, 'stack is logged');
    });

    test('Mismatch on staging', async () => {
      regions.listForClients = async () => [{ id: 'leak-123', name: 'Душанбе' }];
      const { result: r, lines } = await captureLog(() => call('GET', '/v1/regions'));
      assert.equal(r.status, 500);
      assert.equal(r.json.code, 'internal');
      const entry = apiLog(lines).find((l) => l.msg === 'contract_response_mismatch');
      assert.equal(entry.route, 'GET /v1/regions');
      assert.ok(entry.issues.some((i) => i.path === '0.status'));
      // Contract mismatch log contains no data
      assert.ok(!lines.join('').includes('leak-123') && !lines.join('').includes('Душанбе'));
    });

    test('Mismatch on production', async () => {
      regions.listForClients = async () => [{ id: 'leak-123', name: 'Душанбе' }];
      const prev = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const { result: r, lines } = await captureLog(() => call('GET', '/v1/regions'));
        assert.equal(r.status, 200);
        assert.deepEqual(r.json, [{ id: 'leak-123', name: 'Душанбе' }]);
        assert.ok(lines.some((l) => l.includes('contract_response_mismatch')));
      } finally { process.env.NODE_ENV = prev; }
    });
  });

  test('Known error keeps its code', async () => {
    const r = await call('POST', '/v1/admin/users/00000000-0000-0000-0000-000000000000/reset-totp', { cookie: adminCookie, body: { reason: 'x' } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'restrict_reason_length');
  });
});
