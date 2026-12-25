// Интеграционные тесты модерации аккаунтов на Postgres (база ayon_test).
// Сценарии: openspec/specs/account-moderation.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { eq, and } = require('drizzle-orm');
const { accounts, outboxEvents, auditLog } = require('@ayon/db');
const { OtpRepository, UsersRepository, ModerationRepository } = require('../dist/index.js');
const { setup, randomPhone, randomEmail, giveDocuments, uploadDocuments } = require('./_db.js');

let db, crypto, otpDev, usersRepo, mod, moderatorId;

before(async () => {
  let otpKey;
  ({ db, crypto, otpKey } = await setup());
  otpDev = new OtpRepository(db, crypto, otpKey, { NODE_ENV: 'development', AUTH_DEV_OTP_CODE: '000000' });
  usersRepo = new UsersRepository(db, crypto);
  mod = new ModerationRepository(db, crypto);
  // Аккаунты прошлых прогонов зашифрованы другими случайными ключами — убираем их из очереди.
  await db.update(accounts).set({ reviewStatus: 'approved' }).where(eq(accounts.reviewStatus, 'pending'));
  moderatorId = await usersRepo.createStaff({ fullName: 'Модератор', email: randomEmail(), role: 'moderator', tempPassword: 'temporary-mod-01', actorId: null });
});
after(async () => { await db.$client.end(); });

async function register(kind = 'company', withDocuments = true) {
  const phone = randomPhone();
  const { token } = await otpDev.verify({ phone, purpose: 'register', code: '000000' });
  const reg = await db.transaction(async (tx) => {
    await otpDev.consumeToken(tx, { token, phone, purpose: 'register', expiredCode: 'registration_expired' });
    const r = await usersRepo.registerClient(tx, kind === 'company'
      ? { phone, kind, fullName: 'Алишер Рахимов', email: randomEmail(), password: 'correct-horse-battery', company: { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе' } }
      : { phone, kind, fullName: 'Алишер Рахимов', email: randomEmail(), password: 'correct-horse-battery', person: { passportNumber: 'A1234567', issuedBy: 'ОВД Душанбе', issuedAt: '2020-01-01', birthDate: '1990-05-05' } });
    return { ...r, phone };
  });
  if (withDocuments) await giveDocuments(db, crypto, reg, kind);
  return reg;
}

const fix = { fullName: 'Алишер Рахимов', company: { name: 'ООО «Памир Трейд»', taxId: '020099999', legalAddress: 'Душанбе, Рудаки 1' } };

test('new account is pending, in the queue and its status is in profile', async () => {
  const { userId, accountId } = await register();
  const q = await mod.queue(1000);
  assert.ok(q.some((a) => a.id === accountId && a.owner.phone && a.taxId === '020012345'));
  const me = await usersRepo.profile(userId);
  assert.equal(me.accounts[0].reviewStatus, 'pending');
  assert.equal(me.accounts[0].reviewComment, null);
});

test('queue is ordered oldest first', async () => {
  const a = await register();
  const b = await register();
  await db.update(accounts).set({ submittedAt: new Date('2020-01-01T11:00:00Z') }).where(eq(accounts.id, a.accountId));
  await db.update(accounts).set({ submittedAt: new Date('2020-01-01T10:00:00Z') }).where(eq(accounts.id, b.accountId));
  const ids = (await mod.queue(1000)).map((x) => x.id);
  assert.ok(ids.indexOf(b.accountId) < ids.indexOf(a.accountId));
});

test('approve: status approved, out of queue, audited; second decision is rejected', async () => {
  const { accountId } = await register();
  await mod.approve(accountId, moderatorId);
  assert.equal(await mod.reviewStatus(accountId), 'approved');
  assert.ok(!(await mod.queue(1000)).some((a) => a.id === accountId));
  await assert.rejects(mod.returnForCorrection(accountId, moderatorId, 'ИНН не совпадает с названием'), { code: 'review_already_decided', status: 409 });
  assert.equal(await mod.reviewStatus(accountId), 'approved');
  const audit = await db.select().from(auditLog).where(and(eq(auditLog.entityId, accountId), eq(auditLog.action, 'account.review.approved')));
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actorId, moderatorId);
});

test('two moderators at once: exactly one decision wins', async () => {
  const { accountId } = await register();
  const r = await Promise.allSettled([mod.approve(accountId, moderatorId), mod.returnForCorrection(accountId, moderatorId, 'ИНН не совпадает с названием')]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(r.find((x) => x.status === 'rejected').reason.code, 'review_already_decided');
});

test('return: comment shown to client, SMS event with encrypted phone only, audited with comment', async () => {
  const { userId, accountId, phone } = await register();
  await assert.rejects(mod.returnForCorrection(accountId, moderatorId, ' коротко '), { code: 'review_comment_required' });
  await mod.returnForCorrection(accountId, moderatorId, 'ИНН не совпадает с названием компании');
  const me = await usersRepo.profile(userId);
  assert.equal(me.accounts[0].reviewStatus, 'returned');
  assert.equal(me.accounts[0].reviewComment, 'ИНН не совпадает с названием компании');
  const [ev] = await db.select().from(outboxEvents).where(and(eq(outboxEvents.aggregateId, accountId), eq(outboxEvents.kind, 'account-review-returned')));
  assert.ok(!JSON.stringify(ev.payload).includes(phone.slice(4)), 'phone is encrypted in outbox');
  assert.ok(!JSON.stringify(ev.payload).includes('ИНН'), 'comment is not in SMS event');
  assert.deepEqual(mod.readSmsEvent(ev.payload), { phone, locale: 'ru' });
  const [a] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, accountId), eq(auditLog.action, 'account.review.returned')));
  assert.equal(a.meta.comment, 'ИНН не совпадает с названием компании');
});

test('edit is locked while pending; after return client fixes and resubmits', async () => {
  const { userId, accountId } = await register();
  const body = { ...fix };
  await assert.rejects(mod.updateProfile(accountId, userId, body), { code: 'profile_locked', status: 409 });
  await assert.rejects(mod.resubmit(accountId, userId), { code: 'profile_locked' });
  await mod.returnForCorrection(accountId, moderatorId, 'ИНН не совпадает с названием компании');
  await mod.updateProfile(accountId, userId, body);
  const [a] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  assert.equal(a.taxId, '020099999');
  await mod.resubmit(accountId, userId);
  const me = await usersRepo.profile(userId);
  assert.equal(me.accounts[0].reviewStatus, 'pending');
  assert.equal(me.accounts[0].reviewComment, null);
  assert.ok((await mod.queue(1000)).some((x) => x.id === accountId));
  await assert.rejects(mod.updateProfile(accountId, userId, body), { code: 'profile_locked' });
});

test('fix does not change email (change add-account-profile: email only with confirmation)', async () => {
  const { userId, accountId } = await register();
  const before = (await usersRepo.profile(userId)).email;
  await mod.returnForCorrection(accountId, moderatorId, 'Проверьте email владельца');
  await mod.updateProfile(accountId, userId, { ...fix, email: randomEmail() });
  assert.equal((await usersRepo.profile(userId)).email, before);
});

test('approved account: change goes back to review and queue, no change keeps approved', async () => {
  const { userId, accountId } = await register();
  await mod.approve(accountId, moderatorId);
  const same = { fullName: 'Алишер Рахимов', company: { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе' } };
  assert.equal(await mod.updateProfile(accountId, userId, same), 'approved');
  assert.equal(await mod.reviewStatus(accountId), 'approved');
  assert.equal(await mod.updateProfile(accountId, userId, { ...same, company: { ...same.company, name: 'ООО «Памир Трейд Групп»' } }), 'pending');
  assert.equal(await mod.reviewStatus(accountId), 'pending');
  assert.ok((await mod.queue(1000)).some((x) => x.id === accountId));
  await assert.rejects(mod.updateProfile(accountId, userId, same), { code: 'profile_locked', status: 409 });
});

test('another client cannot edit or resubmit the account', async () => {
  const { accountId } = await register();
  const stranger = await register();
  await mod.returnForCorrection(accountId, moderatorId, 'ИНН не совпадает с названием компании');
  await assert.rejects(mod.updateProfile(accountId, stranger.userId, { ...fix }), { code: 'not_found' });
  await assert.rejects(mod.resubmit(accountId, stranger.userId), { code: 'not_found' });
});

test('moderator card shows passport with audit; engineer gets not_found; passport stays encrypted after fix', async () => {
  const { userId, accountId } = await register('person');
  const card = await mod.card(accountId, { id: moderatorId, role: 'moderator' });
  assert.equal(card.person.passportNumber, 'A1234567');
  assert.ok((await db.select().from(auditLog).where(and(eq(auditLog.entityId, accountId), eq(auditLog.action, 'account.identity.revealed')))).some((r) => r.actorId === moderatorId));
  await assert.rejects(mod.card(accountId, { id: userId, role: 'engineer' }), { code: 'not_found' });
  assert.equal((await usersRepo.readIdentityDocument(accountId, { id: moderatorId, role: 'moderator' })).passportNumber, 'A1234567');
  await mod.returnForCorrection(accountId, moderatorId, 'Серия паспорта не читается');
  await mod.updateProfile(accountId, userId, { fullName: 'Алишер Рахимов', email: randomEmail(), person: { passportNumber: 'B7654321', issuedBy: 'ОВД Душанбе', issuedAt: '2020-01-01', birthDate: '1990-05-05' } });
  const [a] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  assert.ok(!a.identityDocumentEncrypted.includes('B7654321'));
  assert.equal((await mod.ownProfile(accountId, userId)).person.passportNumber, 'B7654321');
});

test('moderator is listed among staff', async () => {
  assert.ok((await usersRepo.listStaff()).some((s) => s.id === moderatorId && s.role === 'moderator'));
});

// ---- документы (change add-identity-documents)

test('account without documents: cannot be approved, resubmitted or edited; stays pending', async () => {
  const { userId, accountId } = await register('company', false);
  await assert.rejects(mod.approve(accountId, moderatorId), { code: 'review_documents_missing', status: 409 });
  assert.equal(await mod.reviewStatus(accountId), 'pending');
  await mod.returnForCorrection(accountId, moderatorId, 'Загрузите шаҳодатнома компании');
  const missing = (e) => e.code === 'validation_failed' && e.details.fields['documents.companyCertificate'] === 'document_required';
  await assert.rejects(mod.resubmit(accountId, userId), missing);
  await assert.rejects(mod.updateProfile(accountId, userId, fix), missing);
  await mod.updateProfile(accountId, userId, { ...fix, documents: await uploadDocuments(db, crypto, { userId }, 'company') });
  await mod.resubmit(accountId, userId);
  await mod.approve(accountId, moderatorId);
});

test('replacing one passport photo keeps the other; approved account goes back to review', async () => {
  const { userId, accountId } = await register('person');
  await mod.approve(accountId, moderatorId);
  const before = (await mod.ownProfile(accountId, userId)).documents;
  assert.deepEqual(before.map((d) => d.slot), ['passport_front', 'passport_back']);
  const { passportFront } = await uploadDocuments(db, crypto, { userId }, 'person');
  const same = { fullName: 'Алишер Рахимов', person: { passportNumber: 'A1234567', issuedBy: 'ОВД Душанбе', issuedAt: '2020-01-01', birthDate: '1990-05-05' } };
  assert.equal(await mod.updateProfile(accountId, userId, { ...same, documents: { passportFront } }), 'pending');
  const after = (await mod.card(accountId, { id: moderatorId, role: 'moderator' })).documents;
  assert.deepEqual(after.map((d) => d.id), [passportFront, before[1].id]);
});

test('earlier account with passport issuer: form without it changes nothing, issuer stays', async () => {
  const { userId, accountId } = await register('person');
  await mod.approve(accountId, moderatorId);
  const same = { fullName: 'Алишер Рахимов', person: { passportNumber: 'A1234567', issuedAt: '2020-01-01', birthDate: '1990-05-05' } };
  assert.equal(await mod.updateProfile(accountId, userId, same), 'approved');
  assert.equal((await mod.ownProfile(accountId, userId)).person.issuedBy, 'ОВД Душанбе');
});
