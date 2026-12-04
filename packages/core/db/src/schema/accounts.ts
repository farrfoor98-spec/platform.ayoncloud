import { pgTable, text, boolean, uuid, pgEnum, primaryKey, timestamp, integer } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_common';

export const roleEnum = pgEnum('role', ['client', 'engineer', 'accountant', 'admin']);

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  phoneEncrypted: text('phone_encrypted'),         // lib/field-crypto
  phoneHash: text('phone_hash'),                   // слепой индекс для поиска по телефону
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),     // argon2id
  totpSecretEncrypted: text('totp_secret_encrypted'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  role: roleEnum('role').notNull().default('client'),
  locale: text('locale').notNull().default('ru'),    // ru | tg | en
  ...timestamps,
});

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
  balanceCache: integer('balance_cache').notNull().default(0), // дирамы; истина — в ledger_entries
  isBlocked: boolean('is_blocked').notNull().default(false),
  ...timestamps,
});

export const accountMembers = pgTable('account_members', {
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  role: text('role', { enum: ['owner', 'member', 'billing'] }).notNull().default('owner'),
}, (t) => ({ pk: primaryKey({ columns: [t.accountId, t.userId] }) }));

export const sshKeys = pgTable('ssh_keys', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  name: text('name').notNull(),
  publicKey: text('public_key').notNull(),
  ...timestamps,
});
