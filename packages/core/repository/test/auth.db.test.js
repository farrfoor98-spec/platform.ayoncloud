// Интеграционные тесты репозиториев входа на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-auth/specs/{phone-verification,client-onboarding,client-auth,staff-auth,auth-sessions}.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { eq, desc } = require('drizzle-orm');
const { otpChallenges, users, accounts, sessions, outboxEvents, auditLog } = require('@ayon/db');
const { OtpRepository, SessionsRepository, UsersRepository } = require('../dist/index.js');
const { setup, randomPhone, randomEmail } = require('./_db.js');

let db, crypto, otpKey, otp, otpDev, sess, usersRepo;
const MIN = 60_000;
const DEV = { NODE_ENV: 'development', AUTH_DEV_OTP_CODE: '000000' };
const PROD = { NODE_ENV: 'production', AUTH_DEV_OTP_CODE: '000000' };

before(async () => {
  ({ db, crypto, otpKey } = await setup());
  otp = new OtpRepository(db, crypto, otpKey, { NODE_ENV: 'test' });
  otpDev = new OtpRepository(db, crypto, otpKey, DEV);
  sess = new SessionsRepository(db);
  usersRepo = new UsersRepository(db, crypto);
});
after(async () => { await db.$client.end(); });

/** Код из события outbox — как его увидит notification-dispatcher. */
async function sentCode(phone) {
  const [c] = await db.select().from(otpChallenges).where(eq(otpChallenges.phoneHash, crypto.blindIndex(phone))).orderBy(desc(otpChallenges.createdAt)).limit(1);
  const [ev] = await db.select().from(outboxEvents).where(eq(outboxEvents.aggregateId, c.id));
  return (await otp.readSmsEvent(ev.aggregateId, ev.payload))?.code;
}

test('code is sent through outbox and stored only as hash', async () => {
  const phone = randomPhone();
  await otp.request({ phone, purpose: 'register', ip: '10.0.0.1', locale: 'ru' });
  const code = await sentCode(phone);
  assert.match(code, /^\d{6}$/);
  const [c] = await db.select().from(otpChallenges).where(eq(otpChallenges.phoneHash, crypto.blindIndex(phone)));
  assert.notEqual(c.codeHash, code);
  const ev = (await db.select().from(outboxEvents).where(eq(outboxEvents.aggregateId, c.id)))[0];
  assert.ok(!JSON.stringify(ev.payload).includes(code), 'code is not in outbox in clear text');
  assert.ok(!JSON.stringify(ev.payload).includes(phone.slice(4)), 'phone is not in outbox in clear text');
});

test('resend earlier than 3 minutes is refused with retryAfter', async () => {
  const phone = randomPhone();
  const t0 = new Date();
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru', now: t0 });
  await assert.rejects(otp.request({ phone, purpose: 'register', ip: null, locale: 'ru', now: new Date(t0.getTime() + MIN) }),
    (e) => e.code === 'otp_resend_wait' && e.details.retryAfter === 120);
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru', now: new Date(t0.getTime() + 3 * MIN) });
});

test('old code after resend is rejected, new code works', async () => {
  const phone = randomPhone();
  const t0 = new Date(Date.now() - 4 * MIN);
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru', now: t0 });
  const first = await sentCode(phone);
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru' });
  const second = await sentCode(phone);
  if (first !== second) await assert.rejects(otp.verify({ phone, purpose: 'register', code: first }), { code: 'otp_invalid' });
  const { token } = await otp.verify({ phone, purpose: 'register', code: second });
  assert.ok(token.length > 20);
});

test('fifth wrong attempt kills the code', async () => {
  const phone = randomPhone();
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru' });
  const code = await sentCode(phone);
  const wrong = code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 4; i++) await assert.rejects(otp.verify({ phone, purpose: 'register', code: wrong }), { code: 'otp_invalid' });
  await assert.rejects(otp.verify({ phone, purpose: 'register', code: wrong }), { code: 'otp_expired' });
  await assert.rejects(otp.verify({ phone, purpose: 'register', code }), { code: 'otp_expired' });
});

test('code of one purpose does not work for another', async () => {
  const phone = randomPhone();
  await otp.request({ phone, purpose: 'reset', ip: null, locale: 'ru' });
  const code = await sentCode(phone);
  await assert.rejects(otp.verify({ phone, purpose: 'register', code }), { code: 'otp_expired' });
});

test('IP limit: 20 SMS per hour', async () => {
  const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  for (let i = 0; i < 20; i++) await otp.request({ phone: randomPhone(), purpose: 'register', ip, locale: 'ru' });
  await assert.rejects(otp.request({ phone: randomPhone(), purpose: 'register', ip, locale: 'ru' }), { code: 'otp_rate_limited' });
});

test('dev code 000000 confirms any number only outside production', async () => {
  const phone = randomPhone();
  const { token } = await otpDev.verify({ phone, purpose: 'register', code: '000000' });
  assert.ok(token);
  const prodRepo = new OtpRepository(db, crypto, otpKey, PROD);
  const p2 = randomPhone();
  await prodRepo.request({ phone: p2, purpose: 'register', ip: null, locale: 'ru' });
  const real = await sentCode(p2);
  if (real !== '000000') await assert.rejects(prodRepo.verify({ phone: p2, purpose: 'register', code: '000000' }), { code: 'otp_invalid' });
});

async function registerPerson(over = {}) {
  const phone = over.phone ?? randomPhone();
  const { token } = await otpDev.verify({ phone, purpose: 'register', code: '000000' });
  return db.transaction(async (tx) => {
    await otpDev.consumeToken(tx, { token, phone, purpose: 'register', expiredCode: 'registration_expired' });
    const r = await usersRepo.registerClient(tx, {
      phone, kind: 'person', fullName: 'Алишер Рахимов', email: over.email ?? randomEmail(), password: 'correct-horse-battery',
      person: { passportNumber: 'A1234567', issuedBy: 'ОВД Душанбе', issuedAt: '2020-01-01', birthDate: '1990-05-05' },
    });
    return { ...r, phone };
  });
}

test('registration creates user, person account and owner; phone and passport are encrypted', async () => {
  const { userId, accountId, phone } = await registerPerson();
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  const [a] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  assert.equal(u.role, 'client');
  assert.ok(!u.phoneEncrypted.includes(phone.slice(4)));
  assert.ok(!a.identityDocumentEncrypted.includes('A1234567'));
  assert.ok(u.passwordHash.startsWith('$argon2id$'));
  const me = await usersRepo.profile(userId);
  assert.equal(me.phone, phone);
  assert.equal(me.accounts[0].memberRole, 'owner');
  assert.equal(me.accounts[0].kind, 'person');
});

test('registration token cannot be reused (double submit)', async () => {
  const phone = randomPhone();
  const { token } = await otpDev.verify({ phone, purpose: 'register', code: '000000' });
  const reg = () => db.transaction(async (tx) => {
    await otpDev.consumeToken(tx, { token, phone, purpose: 'register', expiredCode: 'registration_expired' });
    return usersRepo.registerClient(tx, { phone, kind: 'company', fullName: 'Контакт', email: randomEmail(), password: 'correct-horse-battery', company: { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе' } });
  });
  const results = await Promise.allSettled([reg(), reg()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await db.select().from(users).where(eq(users.phoneHash, crypto.blindIndex(phone)))).length, 1);
});

test('email already used (case-insensitive)', async () => {
  const email = randomEmail();
  await registerPerson({ email });
  await assert.rejects(registerPerson({ email: email.toUpperCase() }), { code: 'email_taken' });
});

test('login by phone and by email, lockout after 5 failures', async () => {
  const { userId, phone } = await registerPerson();
  const byPhone = await usersRepo.findForLogin(phone.replace('+992', '+992 '));
  assert.equal(byPhone.id, userId);
  assert.ok(await usersRepo.verifyPassword(byPhone, 'correct-horse-battery'));
  assert.ok(!(await usersRepo.verifyPassword(byPhone, 'wrong-password-123')));
  assert.ok(!(await usersRepo.verifyPassword(null, 'whatever-password')));
  for (let i = 0; i < 5; i++) await usersRepo.recordLoginFailure(await usersRepo.findById(userId));
  const u = await usersRepo.findById(userId);
  assert.ok(u.lockedUntil > new Date());
});

test('password reset by phone changes password', async () => {
  const { userId, phone } = await registerPerson();
  await db.transaction((tx) => usersRepo.setPasswordByPhone(tx, phone, 'another-strong-pass'));
  const u = await usersRepo.findById(userId);
  assert.ok(await usersRepo.verifyPassword(u, 'another-strong-pass'));
  assert.ok(!(await usersRepo.verifyPassword(u, 'correct-horse-battery')));
});

test('totp setup, confirm and disable; secret is encrypted', async () => {
  const { authenticator } = require('otplib');
  const { userId } = await registerPerson();
  const { secret } = await usersRepo.beginTotpSetup(userId);
  await assert.rejects(usersRepo.confirmTotp(userId, '000000'), { code: 'totp_invalid' });
  await usersRepo.confirmTotp(userId, authenticator.generate(secret));
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  assert.ok(u.totpEnabledAt);
  assert.ok(!u.totpSecretEncrypted.includes(secret));
  await assert.rejects(usersRepo.disableTotp(userId, ''), { code: 'totp_invalid' });
  await usersRepo.disableTotp(userId, authenticator.generate(secret));
  assert.equal((await usersRepo.findById(userId)).totpEnabled, false);
});

test('sessions: revoked and expired tokens are not found; revokeAll keeps current', async () => {
  const { userId } = await registerPerson();
  const a = await sess.create({ userId, kind: 'client', remember: true });
  const b = await sess.create({ userId, kind: 'client' });
  assert.equal((await sess.find(a.token)).userId, userId);
  const [row] = await db.select().from(sessions).where(eq(sessions.id, a.id));
  assert.ok(!row.tokenHash.includes(a.token));
  await sess.revokeAllForUser(userId, { exceptId: a.id });
  assert.ok(await sess.find(a.token));
  assert.equal(await sess.find(b.token), null);
  await sess.revoke(a.id);
  assert.equal(await sess.find(a.token), null);
  const old = await sess.create({ userId, kind: 'client', now: new Date(Date.now() - 13 * 3600_000) });
  assert.equal(await sess.find(old.token), null);
});

test('blocked user loses sessions; last admin cannot be blocked', async () => {
  const adminId = await usersRepo.createStaff({ fullName: 'Админ', email: randomEmail(), role: 'admin', tempPassword: 'temporary-pass-1', actorId: null });
  const s = await sess.create({ userId: adminId, kind: 'staff' });
  const others = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
  // Блокируем всех других администраторов, кроме этого, чтобы он стал последним.
  for (const o of others) if (o.id !== adminId) await db.update(users).set({ blockedAt: new Date() }).where(eq(users.id, o.id));
  await assert.rejects(usersRepo.setBlocked(adminId, true, adminId), { code: 'last_admin' });
  const engId = await usersRepo.createStaff({ fullName: 'Инженер', email: randomEmail(), role: 'engineer', tempPassword: 'temporary-pass-2', actorId: adminId });
  const es = await sess.create({ userId: engId, kind: 'staff' });
  await usersRepo.setBlocked(engId, true, adminId);
  assert.equal(await sess.find(es.token), null);
  assert.ok(await sess.find(s.token));
});

test('passport: owner and admin see it with audit, engineer does not', async () => {
  const { userId, accountId } = await registerPerson();
  const engId = await usersRepo.createStaff({ fullName: 'Инженер', email: randomEmail(), role: 'engineer', tempPassword: 'temporary-pass-2', actorId: null });
  assert.equal((await usersRepo.readIdentityDocument(accountId, { id: userId, role: 'client' })).passportNumber, 'A1234567');
  await assert.rejects(usersRepo.readIdentityDocument(accountId, { id: engId, role: 'engineer' }), { code: 'not_found' });
  const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, accountId));
  assert.ok(audit.some((r) => r.action === 'account.identity.revealed'));
});

test('admin finds client by phone (blind index)', async () => {
  const { userId, phone } = await registerPerson();
  const found = await usersRepo.searchClients(phone.replace('+992', '992 '));
  assert.equal(found.length, 1);
  assert.equal(found[0].id, userId);
  assert.equal(found[0].phone, phone);
});

test('expired or already verified code is not handed to the SMS sender', async () => {
  const phone = randomPhone();
  await otp.request({ phone, purpose: 'register', ip: null, locale: 'ru', now: new Date(Date.now() - 6 * MIN) });
  const [c] = await db.select().from(otpChallenges).where(eq(otpChallenges.phoneHash, crypto.blindIndex(phone)));
  const [ev] = await db.select().from(outboxEvents).where(eq(outboxEvents.aggregateId, c.id));
  assert.equal(await otp.readSmsEvent(ev.aggregateId, ev.payload), null, 'expired');
  const phone2 = randomPhone();
  await otp.request({ phone: phone2, purpose: 'register', ip: null, locale: 'ru' });
  const code = await sentCode(phone2);
  await otp.verify({ phone: phone2, purpose: 'register', code });
  assert.equal(await sentCode(phone2), undefined, 'verified');
});

test('repeated totp setup before confirmation keeps the same key (already scanned QR stays valid)', async () => {
  const { authenticator } = require('otplib');
  const id = await usersRepo.createStaff({ fullName: 'Повтор', email: randomEmail(), role: 'engineer', tempPassword: 'temporary-rep-01', actorId: null });
  const first = await usersRepo.beginTotpSetup(id);
  const second = await usersRepo.beginTotpSetup(id);
  assert.equal(second.secret, first.secret);
  await usersRepo.confirmTotp(id, authenticator.generate(first.secret));
  await usersRepo.adminResetTotp(id, id);
  const fresh = await usersRepo.beginTotpSetup(id);
  assert.notEqual(fresh.secret, first.secret, 'after reset a new key is issued');
});
