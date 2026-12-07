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

export const ProductKind = z.enum(['vps', 'dedicated', 'domain']);
export type ProductKind = z.infer<typeof ProductKind>;
