import { sql } from 'drizzle-orm';
import { type AnyPgColumn, pgTable, text, boolean, uuid, pgEnum, primaryKey, timestamp, integer, bigint, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_common';

export const roleEnum = pgEnum('role', ['client', 'engineer', 'accountant', 'moderator', 'admin']);

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),          // всегда в нижнем регистре
  phoneEncrypted: text('phone_encrypted'),         // lib/field-crypto
  phoneHash: text('phone_hash'),                   // слепой индекс для поиска по телефону
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),     // argon2id
  totpSecretEncrypted: text('totp_secret_encrypted'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  role: roleEnum('role').notNull().default('client'),
  locale: text('locale').notNull().default('ru'),    // ru | tg | en
  // --- вход (change add-auth)
  totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }), // null — второй фактор не подключён
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  failedLoginCount: integer('failed_login_count').notNull().default(0),
  // последний принятый 30-секундный шаг кода из приложения: тот же код второй раз не принимается (change add-2fa)
  totpLastStep: bigint('totp_last_step', { mode: 'number' }),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
}, (t) => ({
  phoneHashUq: uniqueIndex('users_phone_hash_uq').on(t.phoneHash).where(sql`phone_hash IS NOT NULL`),
  // поиск клиентов по части ФИО (change add-admin-clients)
  fullNameTrgm: index('users_full_name_trgm_idx').using('gin', sql`${t.fullName} gin_trgm_ops`),
}));

/**
 * Аккаунт — тот, кому принадлежат услуги и счета: частное лицо или компания.
 * Пользователь может состоять в нескольких аккаунтах («переключатель аккаунта» в сайдбаре).
 */
export const accounts = pgTable('accounts', {
  id: id(),
  kind: text('kind', { enum: ['person', 'company'] }).notNull(),
  name: text('name').notNull(),
  taxId: text('tax_id'),                 // ИНН компании
  legalAddress: text('legal_address'),
  bankDetailsEncrypted: text('bank_details_encrypted'),
  identityDocumentEncrypted: text('identity_document_encrypted'), // паспорт частного лица (JSON) — только через репозиторий
  balanceCache: integer('balance_cache').notNull().default(0), // дирамы; истина — в ledger_entries
  // --- ограничение аккаунта администратором (change add-admin-clients, spec admin-clients → Account restriction):
  // вход остаётся, новые заказы и показ паролей серверов — нет. blocked_at не null — аккаунт ограничен.
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
  blockedReason: text('blocked_reason'),
  blockedBy: uuid('blocked_by').references((): AnyPgColumn => users.id),
  // --- проверка данных модератором (change add-auth, spec account-moderation)
  reviewStatus: text('review_status', { enum: ['pending', 'returned', 'approved'] }).notNull().default('pending'),
  reviewComment: text('review_comment'),           // что исправить; виден клиенту, пока статус returned
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(), // порядок очереди
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: uuid('reviewed_by').references((): AnyPgColumn => users.id),
  ...timestamps,
}, (t) => ({
  reviewQueue: index('accounts_review_queue_idx').on(t.reviewStatus, t.submittedAt),
  // поиск клиентов по части названия (расширение pg_trgm — миграция 0011_pg_trgm)
  nameTrgm: index('accounts_name_trgm_idx').using('gin', sql`${t.name} gin_trgm_ops`),
}));

export const accountMembers = pgTable('account_members', {
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  role: text('role', { enum: ['owner', 'member', 'billing'] }).notNull().default('owner'),
}, (t) => ({ pk: primaryKey({ columns: [t.accountId, t.userId] }) }));

/**
 * Документы аккаунта (change add-identity-documents): фото паспорта и шаҳодатнома. Содержимое — в lib/storage, зашифрованным.
 * account_id = NULL — загружен, но не отправлен с формой, или заменён: очистка через 24 часа.
 * До регистрации загрузку помнит uploaded_phone_hash, в кабинете — uploaded_by; у заменённого нет ни того, ни другого.
 */
export const accountDocuments = pgTable('account_documents', {
  id: id(),
  accountId: uuid('account_id').references(() => accounts.id),
  slot: text('slot', { enum: ['passport_front', 'passport_back', 'company_certificate'] }).notNull(),
  uploadedBy: uuid('uploaded_by').references(() => users.id),
  uploadedPhoneHash: text('uploaded_phone_hash'),
  storageKey: text('storage_key').notNull().unique(), // identity/<uuid>
  fileNameEncrypted: text('file_name_encrypted').notNull(),
  kind: text('kind', { enum: ['jpg', 'png', 'pdf'] }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  accountSlotUq: uniqueIndex('account_documents_account_slot_uq').on(t.accountId, t.slot).where(sql`account_id IS NOT NULL`),
  byPhone: index('account_documents_phone_idx').on(t.uploadedPhoneHash, t.createdAt),
}));

/** Открытые SSH-ключи аккаунта (change add-account-profile). public_key — «тип base64» без комментария. */
export const sshKeys = pgTable('ssh_keys', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  name: text('name').notNull(),
  publicKey: text('public_key').notNull(),
  // SHA256:… — один ключ не добавляется в аккаунт дважды. NULL допускается только ради расширяющей миграции: код пишет всегда.
  fingerprint: text('fingerprint'),
  ...timestamps,
}, (t) => ({
  fingerprintUq: uniqueIndex('ssh_keys_account_fingerprint_uq').on(t.accountId, t.fingerprint),
}));
