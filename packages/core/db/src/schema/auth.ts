import { pgTable, text, uuid, timestamp, integer, boolean, index } from 'drizzle-orm/pg-core';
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
