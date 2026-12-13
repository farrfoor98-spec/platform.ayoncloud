import { pgTable, text, integer, jsonb, uuid, pgEnum, timestamp, pgSequence } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { id, timestamps } from './_common';
import { accounts, users } from './accounts';
import { plans, regions } from './catalog';

export const orderStatusEnum = pgEnum('order_status', ['draft', 'awaiting_payment', 'paid', 'provisioning', 'completed', 'cancelled', 'refunded']);
export const serviceStatusEnum = pgEnum('service_status', ['pending', 'provisioning', 'active', 'suspended', 'terminated', 'failed']);

/** Номера заказов и счетов: пропуски после отката транзакции допустимы (add-vps-ordering, design 4). */
export const orderNumberSeq = pgSequence('order_number_seq', { startWith: 1 });

export const orders = pgTable('orders', {
  id: id(),
  number: integer('number').notNull().unique().default(sql`nextval('order_number_seq')`), // №1048
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  status: orderStatusEnum('status').notNull().default('draft'),
  total: integer('total').notNull(),                     // дирамы
  createdBy: uuid('created_by').references(() => users.id),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  /** Когда клиент принял оферту при оформлении (add-vps-ordering). */
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  ...timestamps,
});

export const orderItems = pgTable('order_items', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  planId: uuid('plan_id').notNull().references(() => plans.id),
  regionId: text('region_id').references(() => regions.id),
  periodMonths: integer('period_months').notNull(),
  /** registrant — данные владельца домена на момент оформления, зашифрованы в @ayon/repository (add-domain-ordering). */
  config: jsonb('config').$type<{ hostname?: string; osTemplateId?: string; addonIds?: string[]; domainName?: string; sshKeyId?: string; registrant?: string }>().notNull(),
  price: integer('price').notNull(),
  /** Снимок цены продления на момент заказа: тариф + дополнения, дирамы за месяц (у домена — за год). Копируется в services.renew_price. */
  renewPrice: integer('renew_price'),
  serviceId: uuid('service_id'),                         // заполняется при выдаче
});

/**
 * Услуга — то, что у клиента есть: сервер или домен.
 * externalId и provider заполняет провайдер. На этапе 1 externalId пуст,
 * на этапе 2 там id ВМ в Proxmox — таблица та же.
 */
export const services = pgTable('services', {
  id: id(),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  planId: uuid('plan_id').notNull().references(() => plans.id),
  regionId: text('region_id').references(() => regions.id),
  kind: text('kind', { enum: ['vps', 'dedicated', 'domain'] }).notNull(),
  name: text('name').notNull(),                          // hostname или домен
  status: serviceStatusEnum('status').notNull().default('pending'),
  provider: text('provider').notNull(),                  // 'manual' | 'proxmox' | 'epp'
  externalId: text('external_id'),
  capabilities: jsonb('capabilities').$type<string[]>().notNull().default([]),
  ipv4: text('ipv4'),
  paidUntil: timestamp('paid_until', { withTimezone: true }),
  /** Цена продления, зафиксированная при покупке (дирамы за месяц, у домена — за год). Продление — по ней, а не по прайсу. */
  renewPrice: integer('renew_price'),
  autoRenew: text('auto_renew', { enum: ['on', 'off'] }).notNull().default('on'),
  ...timestamps,
});

/** Доступы к серверу. Пароль — только в зашифрованном виде (AES-256-GCM). */
export const serviceCredentials = pgTable('service_credentials', {
  id: id(),
  serviceId: uuid('service_id').notNull().references(() => services.id),
  username: text('username').notNull(),
  sshPort: integer('ssh_port').notNull().default(22),
  passwordEncrypted: text('password_encrypted'),
  issuedBy: uuid('issued_by').references(() => users.id), // инженер на этапе 1, null на этапе 2
  revealedAt: timestamp('revealed_at', { withTimezone: true }), // когда клиент увидел
  ...timestamps,
});

/**
 * Задача выдачи. Одна запись на каждое действие с услугой.
 * Этап 1: задача ждёт инженера (state='waiting_human'), её видно в «Очереди выдачи».
 * Этап 2: её берёт воркер и выполняет через Proxmox; при ошибке — снова к человеку.
 */
export const provisioningTasks = pgTable('provisioning_tasks', {
  id: id(),
  serviceId: uuid('service_id').notNull().references(() => services.id),
  action: text('action', { enum: ['create', 'suspend', 'unsuspend', 'terminate', 'reboot', 'reinstall', 'renew_domain', 'set_nameservers'] }).notNull(),
  state: text('state', { enum: ['queued', 'running', 'waiting_human', 'done', 'failed'] }).notNull().default('queued'),
  assigneeId: uuid('assignee_id').references(() => users.id),
  dueAt: timestamp('due_at', { withTimezone: true }),     // SLA
  overdueNotifiedAt: timestamp('overdue_notified_at', { withTimezone: true }), // событие provisioning-task-overdue поставлено (add-notifications)
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  ...timestamps,
});
