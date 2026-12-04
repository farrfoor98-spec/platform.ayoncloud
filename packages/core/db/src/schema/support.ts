import { pgTable, text, uuid, timestamp, jsonb, integer, index } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_common';
import { accounts, users } from './accounts';
import { services } from './orders';

export const domains = pgTable('domains', {
  id: id(),
  serviceId: uuid('service_id').notNull().references(() => services.id),
  fqdn: text('fqdn').notNull().unique(),
  registrar: text('registrar').notNull().default('manual'), // 'manual' → 'epp'
  registrantContactEncrypted: text('registrant_contact_encrypted').notNull(), // ФИО, паспорт — только через репозиторий
  nameservers: jsonb('nameservers').$type<string[]>().notNull().default(['ns1.ayon.tj', 'ns2.ayon.tj']),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  ...timestamps,
});

export const dnsRecords = pgTable('dns_records', {
  id: id(),
  domainId: uuid('domain_id').notNull().references(() => domains.id),
  type: text('type', { enum: ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SRV', 'CAA'] }).notNull(),
  name: text('name').notNull(),
  value: text('value').notNull(),
  ttl: text('ttl').notNull().default('3600'),
  priority: text('priority'),
  ...timestamps,
});

export const tickets = pgTable('tickets', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  serviceId: uuid('service_id').references(() => services.id),
  subject: text('subject').notNull(),
  status: text('status', { enum: ['new', 'in_progress', 'waiting_client', 'resolved'] }).notNull().default('new'),
  assigneeId: uuid('assignee_id').references(() => users.id),
  ...timestamps,
});

export const ticketMessages = pgTable('ticket_messages', {
  id: id(),
  ticketId: uuid('ticket_id').notNull().references(() => tickets.id),
  authorId: uuid('author_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Кто что сделал: выдал доступ, подтвердил платёж, сменил статус региона. */
export const auditLog = pgTable('audit_log', {
  id: id(),
  actorId: uuid('actor_id').references(() => users.id), // null = система/воркер
  action: text('action').notNull(),                     // 'service.credentials.issued'
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  meta: jsonb('meta'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Outbox. Событие пишется в той же транзакции, что и изменение.
 * Диспетчеры забирают пачки через FOR UPDATE SKIP LOCKED с арендой (claimedUntil),
 * повторяют с нарастающей задержкой и после maxAttempts помечают как dead.
 * Успешные события удаляются.
 */
export const outboxEvents = pgTable('outbox_events', {
  id: id(),
  kind: text('kind').notNull(),                         // OutboxEventKind
  aggregateId: text('aggregate_id').notNull(),          // id заказа/услуги/счёта
  payload: jsonb('payload').notNull().default({}),
  attempts: integer('attempts').notNull().default(0),
  availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
  claimedUntil: timestamp('claimed_until', { withTimezone: true }),
  lastError: text('last_error'),
  deadAt: timestamp('dead_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byKindAvailable: index('outbox_kind_available_idx').on(t.kind, t.availableAt) }));
