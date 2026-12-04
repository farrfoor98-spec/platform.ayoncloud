/**
 * Общие типы для api, worker, web и admin.
 * Правило: всё, что видит клиент или пишет админ, описано здесь один раз.
 */
import { z } from 'zod';

// ---- Статусы. Одинаковые на этапе 1 и 2: меняется только то, КТО двигает статус (человек или робот).

/** Жизненный цикл заказа. */
export const OrderStatus = z.enum([
  'draft',            // корзина
  'awaiting_payment', // счёт выставлен
  'paid',             // оплата подтверждена (вебхук или бухгалтер)
  'provisioning',     // услуга выдаётся (инженер или Proxmox)
  'completed',        // все позиции выданы
  'cancelled',
  'refunded',
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

/** Жизненный цикл услуги (сервер, домен). */
export const ServiceStatus = z.enum([
  'pending',       // ждёт выдачи
  'provisioning',
  'active',
  'suspended',     // приостановлена за неуплату
  'terminated',
  'failed',        // выдача не удалась, нужен человек
]);
export type ServiceStatus = z.infer<typeof ServiceStatus>;

export const RegionStatus = z.enum(['live', 'build', 'plan', 'off']);
export type RegionStatus = z.infer<typeof RegionStatus>;

export const ProductKind = z.enum(['vps', 'dedicated', 'domain']);
export type ProductKind = z.infer<typeof ProductKind>;

export const Role = z.enum(['client', 'engineer', 'accountant', 'admin']);
export type Role = z.infer<typeof Role>;

/**
 * Что умеет провайдер. Кабинет показывает кнопку, только если у услуги есть
 * эта возможность. На этапе 1 у ручного провайдера их нет, поэтому кнопок
 * «Перезагрузить» нет. На этапе 2 Proxmox вернёт ['power', 'reinstall', ...]
 * и кнопки появятся без изменения фронтенда.
 */
export const Capability = z.enum([
  'power',        // включить / выключить / перезагрузить
  'reinstall',    // переустановить ОС
  'console',      // VNC-консоль
  'snapshots',
  'backups',
  'resize',       // смена тарифа без переустановки
  'metrics',      // графики нагрузки
  'rdns',
]);
export type Capability = z.infer<typeof Capability>;

// ---- Деньги: только целые дирамы (1 сомони = 100 дирамов). Никаких float.
export const Money = z.object({
  amount: z.number().int(),      // в дирамах
  currency: z.literal('TJS'),
});
export type Money = z.infer<typeof Money>;

/** Что инженер вводит в форме «Выдать доступ». На этапе 2 то же самое вернёт Proxmox. */
export const ProvisionResult = z.object({
  ipv4: z.string().ip({ version: 'v4' }),
  username: z.string().min(1),
  sshPort: z.number().int().min(1).max(65535).default(22),
  password: z.string().min(12).optional(),
  note: z.string().max(2000).optional(),
  externalId: z.string().optional(),
});
export type ProvisionResult = z.infer<typeof ProvisionResult>;

export const Locale = z.enum(['ru', 'tg', 'en']);
export type Locale = z.infer<typeof Locale>;

/** Виды событий outbox. Новое событие = новая строка здесь + обработчик в диспетчере. */
export const OutboxEventKind = z.enum([
  'order-paid',
  'provisioning-task-created',
  'service-provisioned',
  'service-provisioning-failed',
  'invoice-created',
  'invoice-overdue',
  'region-status-changed',
]);
export type OutboxEventKind = z.infer<typeof OutboxEventKind>;
