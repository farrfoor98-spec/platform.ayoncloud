import { DAY, HOUR } from '../shared/time';

/** Срок оплаты счёта за заказ (add-vps-ordering, решение 2026-12-10). Автоотмены нет. */
export const INVOICE_DUE_DAYS = 3;

/** Время Душанбе (UTC+5, без перехода на летнее время): от него считается год в номере счёта. */
const TJ_OFFSET = 5 * HOUR;

/** 42 + 10.12.2026 → «INV-2026-0042». В базе хранится только число. */
export function invoiceLabel(number: number, createdAt: Date): string {
  const year = new Date(createdAt.getTime() + TJ_OFFSET).getUTCFullYear();
  return `INV-${year}-${String(number).padStart(4, '0')}`;
}

/** Срок оплаты: создание + 3 дня. */
export function invoiceDueAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + INVOICE_DUE_DAYS * DAY);
}
