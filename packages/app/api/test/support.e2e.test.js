// E2E-тесты обращений и вложений на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-support-tickets/specs/support.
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
const storageDir = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'ayon-e2e-files-'));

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

async function call(method, path, { body, cookie } = {}) {
  const h = { 'content-type': 'application/json', 'x-requested-with': 'ayon' };
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return { status: res.status, json: text ? JSON.parse(text) : undefined, cookie: setCookie[0]?.split(';')[0] };
}

const randomPhone = () => '+99295' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `d${randomBytes(6).toString('hex')}@example.tj`;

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

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** Загрузка файла: multipart, как браузер. */
async function upload(cookie, bytes, name, type = 'application/octet-stream') {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(base + '/v1/attachments', { method: 'POST', headers: { cookie, 'x-requested-with': 'ayon' }, body: form });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

/** Все ответы клиенту по обращению — текстом, чтобы искать в них заметку. */
async function everythingClientSees(who, number) {
  const list = await call('GET', '/v1/tickets', { cookie: who.cookie });
  const one = await call('GET', `/v1/tickets/${number}`, { cookie: who.cookie });
  return JSON.stringify([list.json, one.json]);
}

describe('support', () => {
  let adminCookie, engineerCookie, accountantCookie, client, other, planId;
  before(async () => {
    const { UsersRepository } = require('@ayon/repository');
    const { FieldCrypto, keysFromEnv } = require('@ayon/lib-field-crypto');
    const { createDb } = require('@ayon/db');
    const email = randomEmail();
    const db = createDb(TEST_URL);
    await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Дилноза Каримова', email, role: 'admin', tempPassword: 'temporary-admin-1', actorId: null });
    await db.$client.end();
    adminCookie = await staffFirstLogin(email, 'temporary-admin-1');
    for (const [role, fullName, set] of [['engineer', 'Фаррух Назаров', (c) => (engineerCookie = c)], ['accountant', 'Бухгалтер', (c) => (accountantCookie = c)]]) {
      const e = randomEmail();
      await call('POST', '/v1/admin/staff', { cookie: adminCookie, body: { fullName, email: e, role, tempPassword: `temporary-${role}-1` } });
      set(await staffFirstLogin(e, `temporary-${role}-1`));
    }
    client = await registerClient();
    other = await registerClient('ООО «Чужой»');
    [{ id: planId }] = await sql`INSERT INTO plans (kind, code, name, specs, price_monthly) VALUES ('vps', ${'vps-sup-' + sfx}, 'VPS S', ${sql.json({})}, 15000) RETURNING id`;
  });

  const newTicket = (who, over = {}) => call('POST', '/v1/tickets', { cookie: who.cookie, body: { subject: 'Сервер не отвечает', text: 'С 12:40 сайт выдаёт 502', attachmentIds: [], ...over } });
  const serviceOf = async (accountId) => (await sql`INSERT INTO services (account_id, plan_id, kind, name, provider) VALUES (${accountId}, ${planId}, 'vps', ${'srv-' + randomBytes(3).toString('hex')}, 'manual') RETURNING id`)[0].id;

  test('create with a service and a file: sequential number, status «Новое», file in the first message', async () => {
    const svc = await serviceOf(client.accountId);
    const f = await upload(client.cookie, PNG, 'screen.png', 'image/png');
    assert.equal(f.status, 201, JSON.stringify(f.json));
    assert.equal(f.json.kind, 'png');
    const a = await newTicket(client, { serviceId: svc, attachmentIds: [f.json.id] });
    assert.equal(a.status, 201, JSON.stringify(a.json));
    const b = await newTicket(client);
    assert.equal(b.json.number, a.json.number + 1);
    const t = await call('GET', `/v1/tickets/${a.json.number}`, { cookie: client.cookie });
    assert.equal(t.status, 200);
    assert.equal(t.json.status, 'new');
    assert.equal(t.json.service.id, svc);
    assert.equal(t.json.messages[0].attachments[0].fileName, 'screen.png');
    assert.ok((await call('GET', '/v1/tickets', { cookie: client.cookie })).json.some((x) => x.number === a.json.number));
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM outbox_events e JOIN tickets t ON t.id::text = e.aggregate_id WHERE t.number = ${a.json.number} AND e.kind = 'ticket-created'`;
    assert.equal(count, 1);
  });

  test('subject of 4 characters → validation_failed on the subject field', async () => {
    const r = await newTicket(client, { subject: 'Сайт' });
    assert.equal(r.status, 400);
    assert.equal(r.json.details.fields.subject, 'ticket_subject_length');
  });

  test('service of another account → ticket_service_invalid', async () => {
    const svc = await serviceOf(other.accountId);
    const r = await newTicket(client, { serviceId: svc });
    assert.equal(r.status, 422);
    assert.equal(r.json.code, 'ticket_service_invalid');
  });

  test('note never reaches the client and its file is 404 for the client; reply shows «Фаррух, инженер»', async () => {
    const t = (await newTicket(client)).json;
    const note = await upload(engineerCookie, Buffer.from('nginx: upstream timed out'), 'nginx.log');
    assert.equal(note.json.kind, 'log');
    assert.equal((await call('POST', `/v1/admin/tickets/${t.number}/messages`, { cookie: engineerCookie, body: { text: 'СЕКРЕТНАЯ-ЗАМЕТКА: клиент на старом тарифе', internal: true, attachmentIds: [note.json.id] } })).status, 204);
    assert.equal((await call('POST', `/v1/admin/tickets/${t.number}/messages`, { cookie: engineerCookie, body: { text: 'Перезапустили nginx, проверьте', internal: false } })).status, 204);
    const seen = await everythingClientSees(client, t.number);
    assert.doesNotMatch(seen, /СЕКРЕТНАЯ-ЗАМЕТКА|nginx\.log|internal/);
    const view = (await call('GET', `/v1/tickets/${t.number}`, { cookie: client.cookie })).json;
    assert.equal(view.status, 'waiting_client');
    assert.deepEqual([view.messages[1].author.name, view.messages[1].author.role], ['Фаррух', 'engineer']);
    assert.equal((await call('GET', `/v1/attachments/${note.json.id}/url`, { cookie: client.cookie })).status, 404);
    const staffView = (await call('GET', `/v1/admin/tickets/${t.number}`, { cookie: adminCookie })).json;
    assert.equal(staffView.messages.filter((m) => m.internal).length, 1);
    assert.equal((await call('GET', `/v1/attachments/${note.json.id}/url`, { cookie: adminCookie })).status, 200);
  });

  test('another account: ticket and its reply → 404', async () => {
    const t = (await newTicket(client)).json;
    assert.equal((await call('GET', `/v1/tickets/${t.number}`, { cookie: other.cookie })).status, 404);
    const r = await call('POST', `/v1/tickets/${t.number}/messages`, { cookie: other.cookie, body: { text: 'чужой' } });
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'ticket_not_found');
  });

  test('reply 20 days after resolution → ticket_closed; 3 days → «В работе»', async () => {
    const old = (await newTicket(client)).json;
    const fresh = (await newTicket(client)).json;
    for (const n of [old.number, fresh.number]) assert.equal((await call('PATCH', `/v1/admin/tickets/${n}`, { cookie: engineerCookie, body: { status: 'resolved' } })).status, 204);
    await sql`UPDATE tickets SET resolved_at = now() - interval '20 days' WHERE number = ${old.number}`;
    await sql`UPDATE tickets SET resolved_at = now() - interval '3 days' WHERE number = ${fresh.number}`;
    const closed = await call('POST', `/v1/tickets/${old.number}/messages`, { cookie: client.cookie, body: { text: 'Снова 502' } });
    assert.equal(closed.status, 409);
    assert.equal(closed.json.code, 'ticket_closed');
    assert.equal((await call('POST', `/v1/tickets/${fresh.number}/messages`, { cookie: client.cookie, body: { text: 'Снова 502' } })).status, 204);
    assert.equal((await call('GET', `/v1/tickets/${fresh.number}`, { cookie: client.cookie })).json.status, 'in_progress');
  });

  test('file of 11 MB → 413 attachment_too_large', async () => {
    const big = Buffer.alloc(11 * 1024 * 1024, 0x61);
    const r = await upload(client.cookie, big, 'big.txt');
    assert.equal(r.status, 413);
    assert.equal(r.json.code, 'attachment_too_large');
  });

  test('.exe renamed to .png → attachment_type', async () => {
    const r = await upload(client.cookie, Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]), 'photo.png', 'image/png');
    assert.equal(r.status, 422);
    assert.equal(r.json.code, 'attachment_type');
  });

  test('signed link downloads as attachment with nosniff; expired or tampered link → 410', async () => {
    const f = (await upload(client.cookie, PNG, 'скрин.png', 'image/png')).json;
    await newTicket(client, { attachmentIds: [f.id] });
    const u = await call('GET', `/v1/attachments/${f.id}/url`, { cookie: client.cookie });
    assert.equal(u.status, 200);
    const ok = await fetch(base + u.json.url);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-disposition'), /^attachment; .*filename\*=UTF-8''%D1%81%D0%BA%D1%80%D0%B8%D0%BD\.png/);
    assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(ok.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), PNG);
    const url = new URL(base + u.json.url);
    url.searchParams.set('exp', String(Date.now() - 1000));
    const expired = await fetch(url);
    assert.equal(expired.status, 410);
    assert.equal((await expired.json()).code, 'attachment_link_expired');
    const noSig = await fetch(`${base}/v1/attachments/${f.id}/download?exp=${Date.now() + 60_000}`);
    assert.equal(noSig.status, 410);
  });

  test('accountant → 403 on the queue, the ticket and uploads', async () => {
    const t = (await newTicket(client)).json;
    assert.equal((await call('GET', '/v1/admin/tickets', { cookie: accountantCookie })).status, 403);
    assert.equal((await call('GET', `/v1/admin/tickets/${t.number}`, { cookie: accountantCookie })).status, 403);
    assert.equal((await upload(accountantCookie, PNG, 'a.png')).status, 403);
    assert.equal((await call('GET', '/v1/admin/tickets', { cookie: engineerCookie })).status, 200);
  });

  test('assignment: engineer ok, accountant → assignee_invalid; queue shows new first', async () => {
    const t = (await newTicket(client)).json;
    const assignees = (await call('GET', '/v1/admin/tickets/assignees', { cookie: engineerCookie })).json;
    const eng = assignees.find((u) => u.fullName === 'Фаррух Назаров');
    assert.ok(eng && !assignees.some((u) => u.role === 'accountant'));
    assert.equal((await call('PATCH', `/v1/admin/tickets/${t.number}`, { cookie: adminCookie, body: { assigneeId: eng.id } })).status, 204);
    const [{ id: accId }] = await sql`SELECT id FROM users WHERE role = 'accountant' LIMIT 1`;
    const bad = await call('PATCH', `/v1/admin/tickets/${t.number}`, { cookie: adminCookie, body: { assigneeId: accId } });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.code, 'assignee_invalid');
    const q = (await call('GET', '/v1/admin/tickets', { cookie: engineerCookie })).json;
    const firstNotNew = q.findIndex((x) => x.status !== 'new');
    assert.ok(firstNotNew === -1 || q.slice(firstNotNew).every((x) => x.status !== 'new'));
    assert.equal(q.find((x) => x.number === t.number).assignee.fullName, 'Фаррух Назаров');
  });

  test('unapproved account cannot create a ticket', async () => {
    const fresh = await registerClient('ООО «Новый»');
    await sql`UPDATE accounts SET review_status = 'pending' WHERE id = ${fresh.accountId}`;
    const r = await newTicket(fresh);
    assert.equal(r.status, 403);
  });
});
