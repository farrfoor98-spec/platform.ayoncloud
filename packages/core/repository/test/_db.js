// Общая подготовка интеграционных тестов: отдельная база ayon_test, миграции, случайные ключи.
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { migrate } = require('drizzle-orm/postgres-js/migrator');
const { createDb } = require('@ayon/db');
const { FieldCrypto } = require('@ayon/lib-field-crypto');

const ADMIN_URL = process.env.DATABASE_URL ?? 'postgres://ayon:ayon@localhost:5432/ayon';
const TEST_URL = process.env.TEST_DATABASE_URL ?? ADMIN_URL.replace(/\/[^/]+$/, '/ayon_test');

async function setup() {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const name = new URL(TEST_URL).pathname.slice(1);
  const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = ${name}`;
  if (!exists) await admin.unsafe(`CREATE DATABASE "${name}"`);
  await admin.end();
  const c = postgres(TEST_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(c), { migrationsFolder: join(__dirname, '..', '..', '..', 'task', 'migrator', 'migrations') });
  await c.end();
  const db = createDb(TEST_URL);
  const crypto = new FieldCrypto({ encryptionKey: randomBytes(32), indexKey: randomBytes(32) });
  return { db, crypto, otpKey: randomBytes(32), url: TEST_URL };
}

/** Случайный таджикский номер, чтобы тесты не мешали друг другу. */
const randomPhone = () => '+99290' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const randomEmail = () => `t${randomBytes(6).toString('hex')}@example.tj`;

/** Загруженные документы пользователя или номера (change add-identity-documents): { passportFront, … } — без файлов в хранилище. */
async function uploadDocuments(db, crypto, owner, kind, now) {
  const { AccountDocumentsRepository } = require('../dist/index.js');
  const { documentField, requiredDocuments } = require('@ayon/types');
  const docs = new AccountDocumentsRepository(db, crypto);
  const out = {};
  for (const slot of requiredDocuments[kind]) {
    out[documentField[slot]] = (await docs.create({ owner, slot, storageKey: 'identity/' + randomBytes(12).toString('hex'), fileName: 'паспорт.jpg', kind: 'jpg', sizeBytes: 10, now })).id;
  }
  return out;
}
/** Привязать документы к аккаунту, как это делает регистрация. */
async function giveDocuments(db, crypto, { userId, accountId }, kind) {
  const { AccountDocumentsRepository } = require('../dist/index.js');
  const documents = await uploadDocuments(db, crypto, { userId }, kind);
  await db.transaction((tx) => AccountDocumentsRepository.bindIn(tx, { accountId, kind, owner: { userId }, documents }));
}

module.exports = { uploadDocuments, giveDocuments, setup, randomPhone, randomEmail, TEST_URL };
