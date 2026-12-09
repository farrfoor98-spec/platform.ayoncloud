import { pgTable, text, integer, boolean, jsonb, uuid, pgEnum, primaryKey } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_common';

export const regionStatusEnum = pgEnum('region_status', ['live', 'build', 'plan', 'off']);

/** Регионы и дата-центры. Админ меняет status на странице «Регионы». */
export const regions = pgTable('regions', {
  id: text('id').primaryKey(),               // 'dyu', 'khj', 'bkh', 'kul', 'khr'
  name: text('name').notNull(),
  lat: text('lat').notNull(),
  lon: text('lon').notNull(),
  status: regionStatusEnum('status').notNull().default('plan'),
  launchNote: text('launch_note'),           // «Запуск весной 2027»
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export interface PlanSpecs {
  cpu?: number; ramGb?: number; diskGb?: number; cpuModel?: string;
  disks?: { type: 'nvme' | 'ssd' | 'hdd'; sizeGb: number }[];
  tld?: string; renewPrice?: number;
}

export const productKindEnum = pgEnum('product_kind', ['vps', 'dedicated', 'domain']);

/**
 * Тариф. Поле provisioner решает, КТО выдаёт услугу:
 * этап 1 — 'manual', этап 2 — 'proxmox'. Меняется в админке, код не трогаем.
 */
export const plans = pgTable('plans', {
  id: id(),
  kind: productKindEnum('kind').notNull(),
  code: text('code').notNull().unique(),     // 'vps-biz'
  name: text('name').notNull(),              // «Бизнес»
  /** vps: cpu, ramGb, diskGb; dedicated: cpuModel, ramGb, disks; domain: tld, renewPrice (дирамы за год). */
  specs: jsonb('specs').$type<PlanSpecs>().notNull(),
  /** Дирамы. У домена — цена регистрации ЗА ГОД (читать через planPrice в @ayon/domain; переименовать после этапа 1). */
  priceMonthly: integer('price_monthly').notNull(),
  provisioner: text('provisioner').notNull().default('manual'),
  providerConfig: jsonb('provider_config').$type<Record<string, unknown>>().notNull().default({}), // напр. шаблон Proxmox на этапе 2
  inStock: boolean('in_stock').notNull().default(true),
  isPublic: boolean('is_public').notNull().default(true),
  ...timestamps,
});

/** Какие регионы доступны для тарифа. */
export const planRegions = pgTable('plan_regions', {
  planId: uuid('plan_id').notNull().references(() => plans.id),
  regionId: text('region_id').notNull().references(() => regions.id),
});

export const osTemplates = pgTable('os_templates', {
  id: text('id').primaryKey(),               // 'ubuntu-24.04'
  name: text('name').notNull(),
  group: text('group', { enum: ['os', 'panel', 'app'] }).notNull(),
  externalRef: jsonb('external_ref').$type<Record<string, string>>().notNull().default({}), // { proxmox: 'vmid:9001' } на этапе 2
  isActive: boolean('is_active').notNull().default(true),
});

/** Какие образы ОС можно поставить на тариф (change add-catalog-admin). У зоны домена строк нет. */
export const planOsTemplates = pgTable('plan_os_templates', {
  planId: uuid('plan_id').notNull().references(() => plans.id),
  osTemplateId: text('os_template_id').notNull().references(() => osTemplates.id),
}, (t) => ({ pk: primaryKey({ columns: [t.planId, t.osTemplateId] }) }));

export const addons = pgTable('addons', {
  id: id(),
  code: text('code').notNull().unique(),     // 'backup', 'extra-ip', 'ddos'
  name: text('name').notNull(),
  priceMonthly: integer('price_monthly').notNull(),
  ...timestamps,
});

/** Скидки за срок: 3 мес. — 5%, 6 — 10%, 12 — 15%. Редактируются в админке. */
export const periodDiscounts = pgTable('period_discounts', {
  months: integer('months').primaryKey(),
  percent: integer('percent').notNull(),
});
