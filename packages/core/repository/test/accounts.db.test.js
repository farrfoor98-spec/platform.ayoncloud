// Интеграционные тесты профиля, аккаунтов, SSH-ключей и смены почты (база ayon_test).
// Сценарии: openspec/changes/add-account-profile/specs/account-profile, account-moderation.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { eq, and, desc } = require('drizzle-orm');
const sshpk = require('sshpk');
const { accountDocuments, accounts, emailChanges, outboxEvents, users } = require('@ayon/db');
const { parseSshPublicKey } = require('@ayon/domain');
const {
  AccountDocumentsRepository, OtpRepository, UsersRepository, ModerationRepository, AccountsRepository, SshKeysRepository, EmailChangesRepository, NotificationsRepository,
} = require('../dist/index.js');
const { setup, randomPhone, randomEmail, uploadDocuments, giveDocuments } = require('./_db.js');

let db, crypto, otpDev, usersRepo, mod, accs, keys, emails, notifications, moderatorId;

before(async () => {
  let otpKey;
  ({ db, crypto, otpKey } = await setup());
  otpDev = new OtpRepository(db, crypto, otpKey, { NODE_ENV: 'development', AUTH_DEV_OTP_CODE: '000000' });
  usersRepo = new UsersRepository(db, crypto);
  mod = new ModerationRepository(db, crypto);
  accs = new AccountsRepository(db, crypto);
  keys = new SshKeysRepository(db);
  emails = new EmailChangesRepository(db, crypto);
  notifications = new NotificationsRepository(db, crypto);
  // Аккаунты прошлых прогонов зашифрованы другими случайными ключами — убираем их из очереди.
  await db.update(accounts).set({ reviewStatus: 'approved' }).where(eq(accounts.reviewStatus, 'pending'));
  moderatorId = await usersRepo.createStaff({ fullName: 'Модератор', email: randomEmail(), role: 'moderator', tempPassword: 'temporary-mod-01', actorId: null });
});
after(async () => { await db.$client.end(); });

async function register(kind = 'company', withDocuments = true) {
  const phone = randomPhone();
  const email = randomEmail();
  const { token } = await otpDev.verify({ phone, purpose: 'register', code: '000000' });
  const r = await db.transaction(async (tx) => {
    await otpDev.consumeToken(tx, { token, phone, purpose: 'register', expiredCode: 'registration_expired' });
    return usersRepo.registerClient(tx, kind === 'company'
      ? { phone, kind, fullName: 'Алишер Рахимов', email, password: 'correct-horse-battery', company: { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе' } }
      : { phone, kind, fullName: 'Алишер Рахимов', email, password: 'correct-horse-battery', person: { passportNumber: 'A1234567', issuedBy: 'ОВД Душанбе', issuedAt: '2020-01-01', birthDate: '1990-05-05' } });
  });
  if (withDocuments) await giveDocuments(db, crypto, r, kind);
  return { ...r, email };
}

const sshPub = (type, opts, comment = 'user@laptop') => {
  const k = sshpk.parseKey(generateKeyPairSync(type, opts).publicKey.export({ type: 'spki', format: 'pem' }), 'pem');
  k.comment = comment;
  return k.toString('ssh');
};
const bank = { bankName: 'Амонатбонк', bic: '350101626', account: '20202972100000000123', corrAccount: null };

// ---- аккаунты и реквизиты

test('bank details are encrypted, readable by member only, and do not send account to review', async () => {
  const { userId, accountId } = await register();
  await mod.approve(accountId, moderatorId);
  assert.equal(await accs.update(accountId, userId, { bank }), 'approved');
  const [row] = await db.select({ b: accounts.bankDetailsEncrypted }).from(accounts).where(eq(accounts.id, accountId));
  assert.ok(row.b && !row.b.includes('Амонатбонк') && !row.b.includes('20202972100000000123'));
  assert.deepEqual((await accs.details(accountId, userId)).bank, bank);
  const stranger = await register();
  await assert.rejects(accs.details(accountId, stranger.userId), { code: 'not_found' });
  await assert.rejects(accs.update(accountId, stranger.userId, { bank }), { code: 'not_found' });
});

test('approved company changing address goes to review; pending company is locked; bank still editable while pending', async () => {
  const { userId, accountId } = await register();
  await mod.approve(accountId, moderatorId);
  assert.equal(await accs.update(accountId, userId, { company: { legalAddress: ' Душанбе ' } }), 'approved');
  assert.equal(await accs.update(accountId, userId, { company: { legalAddress: 'Душанбе, Рудаки 1' } }), 'pending');
  assert.ok((await mod.queue(1000)).some((x) => x.id === accountId));
  await assert.rejects(accs.update(accountId, userId, { company: { taxId: '020099999' } }), { code: 'profile_locked', status: 409 });
  assert.equal(await accs.update(accountId, userId, { bank }), 'pending');
});

test('additional company is pending and owned by the user; other accounts unchanged', async () => {
  const { userId, accountId } = await register('person');
  await mod.approve(accountId, moderatorId);
  const id = await accs.createCompany(userId, { name: 'ООО «Памир Трейд»', taxId: '020012345', legalAddress: 'Душанбе', documents: await uploadDocuments(db, crypto, { userId }, 'company') });
  const list = await accs.listForUser(userId);
  assert.deepEqual(list.map((a) => [a.id, a.reviewStatus, a.memberRole]), [[accountId, 'approved', 'owner'], [id, 'pending', 'owner']]);
  assert.ok((await mod.queue(1000)).some((x) => x.id === id));
});

test('person owner renaming sends the person account to review; company contact rename does not', async () => {
  const p = await register('person');
  await mod.approve(p.accountId, moderatorId);
  await accs.updatePersonal(p.userId, { fullName: 'Алишер Рахимович', locale: 'tg' });
  const [pa] = await db.select().from(accounts).where(eq(accounts.id, p.accountId));
  assert.equal(pa.reviewStatus, 'pending');
  assert.equal(pa.name, 'Алишер Рахимович');
  const [pu] = await db.select({ locale: users.locale }).from(users).where(eq(users.id, p.userId));
  assert.equal(pu.locale, 'tg');

  const c = await register('company');
  await mod.approve(c.accountId, moderatorId);
  await accs.updatePersonal(c.userId, { fullName: 'Фарход Каримов' });
  assert.equal(await mod.reviewStatus(c.accountId), 'approved');
});

test('language-only change keeps person account approved', async () => {
  const p = await register('person');
  await mod.approve(p.accountId, moderatorId);
  await accs.updatePersonal(p.userId, { fullName: ' Алишер Рахимов ', locale: 'en' });
  assert.equal(await mod.reviewStatus(p.accountId), 'approved');
});

// ---- SSH-ключи

test('ssh key: added with fingerprint, duplicate with other comment rejected with name, removed only in own account', async () => {
  const a = await register();
  const b = await register();
  const text = sshPub('ed25519', {});
  const k = await keys.add(a.accountId, a.userId, 'Ноутбук', parseSshPublicKey(text));
  assert.match(k.fingerprint, /^SHA256:/);
  const [kind, body] = text.split(' ');
  await assert.rejects(keys.add(a.accountId, a.userId, 'Другой', parseSshPublicKey(`${kind} ${body} other@pc`)), (e) => {
    assert.equal(e.code, 'ssh_key_duplicate'); assert.equal(e.status, 409); assert.equal(e.details.name, 'Ноутбук'); return true;
  });
  // Тот же ключ в другом аккаунте — можно.
  await keys.add(b.accountId, b.userId, 'Ноутбук', parseSshPublicKey(text));
  await assert.rejects(keys.remove(b.accountId, b.userId, k.id), { code: 'not_found' });
  assert.equal((await keys.list(a.accountId)).length, 1);
  await keys.remove(a.accountId, a.userId, k.id);
  assert.deepEqual(await keys.list(a.accountId), []);
});

test('ssh key: 51st key is rejected', async () => {
  const a = await register();
  for (let i = 0; i < 50; i++) await keys.add(a.accountId, a.userId, `key ${i}`, parseSshPublicKey(sshPub('ed25519', {})));
  await assert.rejects(keys.add(a.accountId, a.userId, 'лишний', parseSshPublicKey(sshPub('ed25519', {}))), { code: 'ssh_key_limit', status: 409 });
});

// ---- смена почты

/** Токен из письма — как его увидит диспетчер. */
async function lastToken(userId) {
  const [r] = await db.select({ id: emailChanges.id }).from(emailChanges).where(eq(emailChanges.userId, userId)).orderBy(desc(emailChanges.createdAt)).limit(1);
  return { id: r.id, token: (await notifications.emailChange(r.id)).token };
}

test('email change: request keeps old email, confirm switches, link works once, token not in outbox', async () => {
  const u = await register();
  const newEmail = randomEmail();
  const p = await emails.request(u.userId, newEmail.toUpperCase());
  assert.equal(p.newEmail, newEmail);
  assert.equal((await usersRepo.profile(u.userId)).email, u.email);
  assert.deepEqual(await emails.pending(u.userId), p);
  const { id, token } = await lastToken(u.userId);
  const ev = await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'email-change-requested'), eq(outboxEvents.aggregateId, id)));
  assert.equal(ev.length, 1);
  assert.ok(!JSON.stringify(ev[0].payload).includes(token));
  const mail = await notifications.emailChange(id);
  assert.equal(mail.oldEmail, u.email);
  assert.equal(mail.newEmail, newEmail);
  assert.equal((await emails.confirm(token)).email, newEmail);
  assert.equal((await usersRepo.profile(u.userId)).email, newEmail);
  assert.equal(await emails.pending(u.userId), null);
  assert.equal((await db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'email-changed'), eq(outboxEvents.aggregateId, id)))).length, 1);
  await assert.rejects(emails.confirm(token), { code: 'email_change_expired', status: 400 });
});

test('email change: same address, taken address, expired and replaced links', async () => {
  const u = await register();
  const other = await register();
  await assert.rejects(emails.request(u.userId, u.email), { code: 'email_same', status: 400 });
  await assert.rejects(emails.request(u.userId, other.email.toUpperCase()), { code: 'email_taken', status: 409 });

  await emails.request(u.userId, randomEmail());
  const first = await lastToken(u.userId);
  await emails.request(u.userId, randomEmail());
  await assert.rejects(emails.confirm(first.token), { code: 'email_change_expired' });

  const now = new Date();
  await emails.request(u.userId, randomEmail(), now);
  const late = await lastToken(u.userId);
  await assert.rejects(emails.confirm(late.token, new Date(now.getTime() + 25 * 3600 * 1000)), { code: 'email_change_expired' });
  await assert.rejects(emails.confirm('nonsense'), { code: 'email_change_expired' });
});

test('email change: address taken meanwhile is rejected on confirm', async () => {
  const u = await register();
  const wanted = randomEmail();
  await emails.request(u.userId, wanted);
  const { token } = await lastToken(u.userId);
  const other = await register();
  await db.update(users).set({ email: wanted }).where(eq(users.id, other.userId));
  await assert.rejects(emails.confirm(token), { code: 'email_taken', status: 409 });
  assert.equal((await usersRepo.profile(u.userId)).email, u.email);
});

// ---- документы (change add-identity-documents, spec identity-documents)

const invalid = (field) => (e) => e.code === 'validation_failed' && e.details.fields[field] === 'document_invalid';

test('someone else\'s or wrong-slot document is rejected', async () => {
  const a = await register();
  const b = await register();
  await mod.approve(a.accountId, moderatorId);
  const foreign = await uploadDocuments(db, crypto, { userId: b.userId }, 'company');
  await assert.rejects(accs.update(a.accountId, a.userId, { documents: foreign }), invalid('documents.companyCertificate'));
  const { passportFront } = await uploadDocuments(db, crypto, { userId: a.userId }, 'person');
  await assert.rejects(accs.update(a.accountId, a.userId, { documents: { companyCertificate: passportFront } }), invalid('documents.companyCertificate'));
  assert.equal(await mod.reviewStatus(a.accountId), 'approved');
});

test('approved account without documents: bank details and language stay editable, reviewed details need the document', async () => {
  const c = await register('company', false);
  const p = await register('person', false);
  for (const id of [c.accountId, p.accountId]) await db.update(accounts).set({ reviewStatus: 'approved' }).where(eq(accounts.id, id));
  assert.equal(await accs.update(c.accountId, c.userId, { bank }), 'approved');
  await assert.rejects(accs.update(c.accountId, c.userId, { company: { legalAddress: 'Худжанд' } }), { code: 'validation_failed' });
  await accs.updatePersonal(p.userId, { locale: 'tg' });
  await assert.rejects(accs.updatePersonal(p.userId, { fullName: 'Новое Имя' }), { code: 'validation_failed' });
  await accs.updatePersonal(p.userId, { fullName: 'Новое Имя', documents: await uploadDocuments(db, crypto, { userId: p.userId }, 'person') });
  assert.equal(await mod.reviewStatus(p.accountId), 'pending');
});

test('registration uploads: 20 per hour per phone, file name encrypted, body sealed', async () => {
  const docs = new AccountDocumentsRepository(db, crypto);
  const owner = { phoneHash: crypto.blindIndex(randomPhone()) };
  const up = (n, now) => docs.create({ owner, slot: 'passport_front', storageKey: `identity/${owner.phoneHash.slice(0, 12)}-${n}`, fileName: 'Рахимов.jpg', kind: 'jpg', sizeBytes: 1, now });
  const r = await Promise.allSettled(Array.from({ length: 21 }, (_, n) => up(n)));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 20);
  assert.equal(r.find((x) => x.status === 'rejected').reason.code, 'document_rate_limited');
  await up('later', new Date(Date.now() + 3_700_000));
  const [row] = await db.select().from(accountDocuments).where(eq(accountDocuments.uploadedPhoneHash, owner.phoneHash)).limit(1);
  assert.ok(!row.fileNameEncrypted.includes('Рахимов'));
  const body = Buffer.from('photo bytes');
  assert.ok(!docs.seal(body).includes(body));
  assert.deepEqual(docs.open(docs.seal(body)), body);
});

test('purge: unsent and replaced documents go after 24 hours, attached stay', async () => {
  const docs = new AccountDocumentsRepository(db, crypto);
  const { userId, accountId } = await register();
  await mod.approve(accountId, moderatorId);
  const [old] = await docs.list(accountId);
  await accs.update(accountId, userId, { documents: await uploadDocuments(db, crypto, { userId }, 'company') });
  await assert.rejects(docs.reveal(accountId, old.id, { id: moderatorId, role: 'moderator' }), { code: 'document_not_found' });
  await docs.purgeOrphans(new Date(Date.now() + 23 * 3_600_000));
  assert.equal((await db.select().from(accountDocuments).where(eq(accountDocuments.id, old.id))).length, 1);
  await docs.purgeOrphans(new Date(Date.now() + 25 * 3_600_000));
  assert.equal((await db.select().from(accountDocuments).where(eq(accountDocuments.id, old.id))).length, 0);
  assert.equal((await docs.list(accountId)).length, 1);
});
