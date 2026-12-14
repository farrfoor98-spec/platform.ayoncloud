// Интеграционные тесты второго фактора на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-2fa/specs/two-factor.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { eq } = require('drizzle-orm');
const { auditLog, backupCodes, outboxEvents, sessions, telegramLinks, users } = require('@ayon/db');
const { base32Decode, totpCode, totpStepAt } = require('@ayon/domain');
const { TwoFactorRepository, UsersRepository, SessionsRepository } = require('../dist/index.js');
const { setup, randomEmail } = require('./_db.js');

let db, crypto, usersRepo, tf, sess;
before(async () => {
  ({ db, crypto } = await setup());
  usersRepo = new UsersRepository(db, crypto);
  tf = new TwoFactorRepository(db, crypto);
  sess = new SessionsRepository(db);
});
after(async () => { await db.$client.end(); });

const step = () => totpStepAt(new Date());
async function withTotp() {
  const [u] = await db.insert(users).values({ email: randomEmail(), fullName: 'Алишер Рахимов', passwordHash: 'x' }).returning();
  const { secret } = await usersRepo.beginTotpSetup(u.id);
  const key = base32Decode(secret);
  const codes = await usersRepo.confirmTotp(u.id, totpCode(key, step()));
  return { id: u.id, key, codes };
}

test('confirm issues 10 backup codes stored only as hashes', async () => {
  const { id, codes } = await withTotp();
  assert.equal(codes.length, 10);
  const rows = await db.select().from(backupCodes).where(eq(backupCodes.userId, id));
  assert.equal(rows.length, 10);
  for (const r of rows) assert.ok(!codes.some((c) => r.codeHash.includes(c.replace('-', ''))));
  assert.deepEqual(await tf.status(id), { backupCodesLeft: 10, telegramLinked: false });
});

test('app code is not accepted twice, a newer step is', async () => {
  const { id, key } = await withTotp();
  assert.equal(await usersRepo.verifyTotp(id, totpCode(key, step())), false, 'confirm already used this step');
  assert.equal(await usersRepo.verifyTotp(id, totpCode(key, step() + 1)), true);
  assert.equal(await usersRepo.verifyTotp(id, totpCode(key, step() + 1)), false);
});

test('backup code works once, case and dash do not matter; a new set replaces the old', async () => {
  const { id, codes } = await withTotp();
  assert.equal(await tf.useBackupCode(id, codes[0].toUpperCase().replace('-', ' ')), 'ok');
  assert.equal(await tf.useBackupCode(id, codes[0]), 'used');
  assert.equal(await tf.useBackupCode(id, 'zzzzz-zzzzz'), 'invalid');
  assert.equal((await tf.status(id)).backupCodesLeft, 9);
  const fresh = await tf.issueBackupCodes(id);
  assert.equal(await tf.useBackupCode(id, codes[1]), 'invalid', 'old set is gone');
  assert.equal(await tf.useBackupCode(id, fresh[0]), 'ok');
});

test('two concurrent uses of one backup code: exactly one succeeds', async () => {
  const { id, codes } = await withTotp();
  const r = await Promise.all([tf.useBackupCode(id, codes[2]), tf.useBackupCode(id, codes[2])]);
  assert.deepEqual(r.sort(), ['ok', 'used']);
});

test('telegram link: one-time token, chat moves to the new user, chat id is encrypted', async () => {
  const a = await withTotp();
  const b = await withTotp();
  const t1 = await tf.createLinkToken(a.id);
  assert.equal(await tf.consumeLinkToken(t1, '555000111'), a.id);
  assert.equal(await tf.consumeLinkToken(t1, '555000111'), null, 'token is one-time');
  const [l] = await db.select().from(telegramLinks).where(eq(telegramLinks.userId, a.id));
  assert.ok(!l.chatIdEncrypted.includes('555000111') && !l.chatIdHash.includes('555000111'));
  assert.equal(await tf.chatIdOf(a.id), '555000111');
  const t2 = await tf.createLinkToken(b.id);
  assert.equal(await tf.consumeLinkToken(t2, '555000111'), b.id);
  assert.equal(await tf.chatIdOf(a.id), null, 'previous owner unlinked');
  const old = await tf.createLinkToken(a.id, new Date(Date.now() - 16 * 60_000));
  assert.equal(await tf.consumeLinkToken(old, '777'), null, 'expired after 15 minutes');
});

test('telegram login code: five wrong attempts close it, right code works once', async () => {
  const { id } = await withTotp();
  assert.equal(await tf.canSendLoginCode(id), true);
  const c1 = await tf.saveLoginCode(id, '482913');
  assert.equal(await tf.canSendLoginCode(id), false, 'once a minute');
  for (let i = 1; i <= 4; i++) assert.equal((await tf.verifyLoginCode(c1, '000000')).status, 'invalid');
  assert.equal((await tf.verifyLoginCode(c1, '000000')).status, 'attempts');
  assert.equal((await tf.verifyLoginCode(c1, '482913')).status, 'attempts', 'closed after five');
  const c2 = await tf.saveLoginCode(id, '123456', new Date(Date.now() + 61_000));
  assert.deepEqual(await tf.verifyLoginCode(c2, '123456', new Date(Date.now() + 62_000)), { status: 'ok', userId: id });
  assert.equal((await tf.verifyLoginCode(c2, '123456', new Date(Date.now() + 63_000))).status, 'expired', 'used once');
  const c3 = await tf.saveLoginCode(id, '654321', new Date(Date.now() + 120_000));
  assert.equal((await tf.verifyLoginCode(c3, '654321', new Date(Date.now() + 120_000 + 5 * 60_000))).status, 'expired');
});

test('admin reset: reason required, codes dropped, sessions closed, audit with reason, outbox event', async () => {
  const { id } = await withTotp();
  await sess.create({ userId: id, kind: 'client' });
  await assert.rejects(usersRepo.adminResetTotp(id, '  ', id), { code: 'restrict_reason_length' });
  await usersRepo.adminResetTotp(id, 'Проверен паспорт в офисе', id);
  const [u] = await db.select().from(users).where(eq(users.id, id));
  assert.equal(u.totpEnabledAt, null);
  assert.equal((await db.select().from(backupCodes).where(eq(backupCodes.userId, id))).length, 0);
  assert.ok((await db.select().from(sessions).where(eq(sessions.userId, id))).every((s) => s.revokedAt));
  const [a] = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
  assert.deepEqual([a.action, a.meta.reason], ['user.totp.reset', 'Проверен паспорт в офисе']);
  const ev = await db.select().from(outboxEvents).where(eq(outboxEvents.aggregateId, id));
  assert.deepEqual(ev.map((e) => e.kind), ['two-factor-reset']);
});
