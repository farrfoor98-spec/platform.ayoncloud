import { pgTable, text, uuid, timestamp, integer, boolean, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { id } from './_common';
import { users } from './accounts';

/**
 * Сессии кабинета и админки. Токен отдаётся клиенту один раз, здесь — только SHA-256 от него.
 * kind: client | staff | mfa_pending (пароль верен, ждём код из приложения).
 */
export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  kind: text('kind', { enum: ['client', 'staff', 'mfa_pending'] }).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  remember: boolean('remember').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ip: text('ip'),
  userAgent: text('user_agent'),
}, (t) => ({ byUser: index('sessions_user_idx').on(t.userId) }));

/**
 * SMS-коды подтверждения номера. Код и выданный после подтверждения токен — только HMAC.
 * purpose: register | reset.
 */
export const otpChallenges = pgTable('otp_challenges', {
  id: id(),
  purpose: text('purpose', { enum: ['register', 'reset'] }).notNull(),
  phoneHash: text('phone_hash').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  tokenHash: text('token_hash'),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byPhone: index('otp_phone_idx').on(t.phoneHash, t.createdAt),
  byIp: index('otp_ip_idx').on(t.ip, t.createdAt),
}));

/**
 * Смена почты (change add-account-profile): до подтверждения users.email не меняется.
 * Токен из ссылки: token_hash (SHA-256) — для поиска, token_encrypted (field-crypto) — чтобы диспетчер собрал письмо.
 * Новый запрос ставит cancelled_at прежним открытым запросам пользователя.
 */
export const emailChanges = pgTable('email_changes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  oldEmail: text('old_email').notNull(),
  newEmail: text('new_email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  tokenEncrypted: text('token_encrypted').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byUser: index('email_changes_user_idx').on(t.userId) }));

// ---- Второй фактор (change add-2fa)

/** Резервные коды: только HMAC (FIELD_INDEX_KEY). Новый набор удаляет прежний. */
export const backupCodes = pgTable('backup_codes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userCode: uniqueIndex('backup_codes_user_code_uq').on(t.userId, t.codeHash) }));

/** Привязка Telegram клиента: чат — только зашифрованным, поиск и уникальность — по слепому индексу. */
export const telegramLinks = pgTable('telegram_links', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  chatIdEncrypted: text('chat_id_encrypted').notNull(),
  chatIdHash: text('chat_id_hash').notNull().unique(),
  linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Одноразовые ссылки на бота для привязки: SHA-256 токена, 15 минут. */
export const telegramLinkTokens = pgTable('telegram_link_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Коды входа из Telegram: 6 цифр, только HMAC; 5 минут, 5 попыток. */
export const telegramLoginCodes = pgTable('telegram_login_codes', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byUser: index('telegram_login_codes_user_idx').on(t.userId, t.createdAt) }));
