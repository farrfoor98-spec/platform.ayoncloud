/**
 * Проверка просрочек раз в минуту (change add-notifications, решение 6): задачи выдачи у инженера и открытые счета
 * с прошедшим сроком получают по одному событию. Повтор безопасен — строка помечается overdue_notified_at.
 * Обращения (change add-support-tickets, решение 5): напоминание о 30 минутах ожидания, автозакрытие через 7 дней
 * и удаление не приложенных за сутки файлов — в том же цикле; так же удаляются не отправленные и заменённые документы
 * аккаунтов (change add-identity-documents).
 */
import type { AccountDocumentsRepository, AttachmentsRepository, BillingRepository, ServicesRepository, TicketsRepository } from '@ayon/repository';
import type { FileStorage } from '@ayon/lib-storage';

export const OVERDUE_INTERVAL_MS = 60_000;

export interface OverdueDeps {
  services: Pick<ServicesRepository, 'markOverdueTasks'>;
  billing: Pick<BillingRepository, 'markOverdueInvoices'>;
  tickets: Pick<TicketsRepository, 'markOverdueTickets' | 'autoCloseTickets'>;
  attachments: Pick<AttachmentsRepository, 'purgeOrphans'>;
  documents: Pick<AccountDocumentsRepository, 'purgeOrphans'>;
  storage: Pick<FileStorage, 'delete'>;
}

export interface OverdueResult { tasks: number; invoices: number; tickets: number; autoClosed: number; orphans: number; documents: number }

export async function checkOverdue(d: OverdueDeps, now = new Date()): Promise<OverdueResult> {
  const tasks = await d.services.markOverdueTasks(now);
  const invoices = await d.billing.markOverdueInvoices(now);
  const tickets = await d.tickets.markOverdueTickets(now);
  const autoClosed = await d.tickets.autoCloseTickets(now);
  const orphans = await purgeOrphanFiles(d.attachments, d.storage, now);
  const documents = await purgeOrphanFiles(d.documents, d.storage, now);
  return { tasks, invoices, tickets, autoClosed, orphans, documents };
}

/** Строки удаляются в базе, затем файлы в хранилище; файл, который не удалось удалить, останется сиротой без строки — это не ошибка доступа. */
export async function purgeOrphanFiles(files: { purgeOrphans(now?: Date): Promise<string[]> }, storage: Pick<FileStorage, 'delete'>, now = new Date()): Promise<number> {
  const keys = await files.purgeOrphans(now);
  for (const k of keys) await storage.delete(k).catch(() => undefined);
  return keys.length;
}
