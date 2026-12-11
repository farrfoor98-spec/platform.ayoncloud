/**
 * Проверка просрочек раз в минуту (change add-notifications, решение 6): задачи выдачи у инженера и открытые счета
 * с прошедшим сроком получают по одному событию. Повтор безопасен — строка помечается overdue_notified_at.
 */
import type { BillingRepository, ServicesRepository } from '@ayon/repository';

export const OVERDUE_INTERVAL_MS = 60_000;

export interface OverdueDeps {
  services: Pick<ServicesRepository, 'markOverdueTasks'>;
  billing: Pick<BillingRepository, 'markOverdueInvoices'>;
}

export async function checkOverdue(d: OverdueDeps, now = new Date()): Promise<{ tasks: number; invoices: number }> {
  const tasks = await d.services.markOverdueTasks(now);
  const invoices = await d.billing.markOverdueInvoices(now);
  return { tasks, invoices };
}
