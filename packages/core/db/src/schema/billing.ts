import { pgTable, text, integer, uuid, timestamp, jsonb, uniqueIndex, pgSequence } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { id, timestamps } from './_common';
import { accounts, users } from './accounts';
import { orders, services } from './orders';

export interface BillingSnapshot { kind: 'person' | 'company'; name: string; taxId: string | null; legalAddress: string | null }

/** Номер счёта показывается как INV-<год>-<0042> (invoiceLabel в @ayon/domain); по годам не сбрасывается. */
export const invoiceNumberSeq = pgSequence('invoice_number_seq', { startWith: 1 });

export const invoices = pgTable('invoices', {
  id: id(),
  number: integer('number').notNull().unique().default(sql`nextval('invoice_number_seq')`),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  orderId: uuid('order_id').references(() => orders.id),       // первичный заказ
  serviceId: uuid('service_id').references(() => services.id), // или продление услуги
  kind: text('kind', { enum: ['order', 'renewal', 'topup'] }).notNull(),
  status: text('status', { enum: ['open', 'paid', 'void'] }).notNull().default('open'),
  total: integer('total').notNull(),
  dueAt: timestamp('due_at', { withTimezone: true }),
  /** Счёт продления: дата окончания, которую он продлевает (add-domain-ordering). Один срок — один счёт. */
  periodEnd: timestamp('period_end', { withTimezone: true }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  /** Когда поставлено событие invoice-overdue (change add-notifications): напоминание уходит один раз. */
  overdueNotifiedAt: timestamp('overdue_notified_at', { withTimezone: true }),
  /** Реквизиты клиента на момент оформления (add-manual-billing): печатаются в PDF, не меняются вместе с аккаунтом. */
  billingSnapshot: jsonb('billing_snapshot').$type<BillingSnapshot>(),
  ...timestamps,
});

/**
 * Платёж из любого источника: карта, QR, перевод по счёту.
 * Уникальность (gateway, external_id) защищает от двойного вебхука.
 */
export const payments = pgTable('payments', {
  id: id(),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id),
  gateway: text('gateway').notNull(),                 // 'manual_invoice' | 'card_x' | 'qr_x'
  externalId: text('external_id').notNull(),          // id транзакции у шлюза или номер платёжки
  amount: integer('amount').notNull(),
  status: text('status', { enum: ['pending', 'succeeded', 'failed', 'refunded'] }).notNull(),
  confirmedBy: uuid('confirmed_by').references(() => users.id), // бухгалтер для переводов
  raw: jsonb('raw'),                                  // тело вебхука для разбора споров
  ...timestamps,
}, (t) => ({ uniq: uniqueIndex('payments_gateway_ext_uniq').on(t.gateway, t.externalId) }));

/**
 * Журнал движения денег. Записи только добавляются, никогда не меняются.
 * Баланс аккаунта = сумма amount. Так баланс всегда можно пересчитать и проверить.
 */
export const ledgerEntries = pgTable('ledger_entries', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  amount: integer('amount').notNull(),               // + пополнение, − списание
  reason: text('reason', { enum: ['payment', 'charge', 'refund', 'adjustment'] }).notNull(),
  invoiceId: uuid('invoice_id').references(() => invoices.id),
  paymentId: uuid('payment_id').references(() => payments.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
