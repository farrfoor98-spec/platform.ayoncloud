import { z } from 'zod';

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
