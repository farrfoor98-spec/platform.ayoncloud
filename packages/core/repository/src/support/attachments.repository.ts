import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { type Db, type Tx, ticketAttachments, ticketMessages, tickets } from '@ayon/db';
import { AppError } from '@ayon/lib-errors';
import { assertAttachmentCount } from '@ayon/domain';
import type { AttachmentFile, NewAttachment, TicketAttachmentItem } from './support.types';

const ORPHAN_TTL_MS = 24 * 3_600_000;
const notFound = () => new AppError('attachment_not_found', 'attachment_not_found', 404);

/**
 * Вложения обращений (change add-support-tickets, spec support → Attachments; design, решение 6).
 * Файл загружается до сообщения (message_id = NULL) и привязывается в транзакции сообщения.
 * Клиенту файл из заметки не отдаётся: условие is_internal = false — в самом запросе.
 */
export class AttachmentsRepository {
  constructor(private readonly db: Db) {}

  async create(a: NewAttachment): Promise<TicketAttachmentItem> {
    const [row] = await this.db.insert(ticketAttachments).values({ uploadedBy: a.userId, storageKey: a.storageKey, fileName: a.fileName, kind: a.kind, sizeBytes: a.sizeBytes })
      .returning({ id: ticketAttachments.id, fileName: ticketAttachments.fileName, kind: ticketAttachments.kind, sizeBytes: ticketAttachments.sizeBytes });
    return row!;
  }

  /**
   * Привязать до 5 своих ещё не приложенных файлов к сообщению. Чужой, уже приложенный или неизвестный id → attachment_invalid 422.
   */
  static async bindIn(tx: Tx, ids: string[], userId: string, messageId: string): Promise<void> {
    const unique = [...new Set(ids)];
    assertAttachmentCount(unique.length);
    if (!unique.length) return;
    const rows = await tx.select({ id: ticketAttachments.id }).from(ticketAttachments)
      .where(and(inArray(ticketAttachments.id, unique), eq(ticketAttachments.uploadedBy, userId), isNull(ticketAttachments.messageId))).for('update');
    if (rows.length !== unique.length) throw new AppError('attachment_invalid', 'attachment_invalid', 422, { fields: { attachmentIds: 'attachment_invalid' } });
    await tx.update(ticketAttachments).set({ messageId }).where(inArray(ticketAttachments.id, unique));
  }

  /** Файл для участника аккаунта: из обращения его аккаунта и не из заметки, либо свой ещё не приложенный. */
  async forClient(accountId: string, userId: string, id: string): Promise<AttachmentFile> {
    const [row] = await this.db.select({ a: ticketAttachments, internal: ticketMessages.isInternal, accountId: tickets.accountId }).from(ticketAttachments)
      .leftJoin(ticketMessages, eq(ticketMessages.id, ticketAttachments.messageId))
      .leftJoin(tickets, eq(tickets.id, ticketMessages.ticketId))
      .where(eq(ticketAttachments.id, id));
    if (!row) throw notFound();
    const own = row.a.messageId === null && row.a.uploadedBy === userId;
    const visible = row.a.messageId !== null && row.internal === false && row.accountId === accountId;
    if (!own && !visible) throw notFound();
    return toFile(row.a);
  }

  /** Файл для сотрудника: любой приложенный, либо свой ещё не приложенный. */
  async forStaff(userId: string, id: string): Promise<AttachmentFile> {
    const [a] = await this.db.select().from(ticketAttachments).where(eq(ticketAttachments.id, id));
    if (!a || (a.messageId === null && a.uploadedBy !== userId)) throw notFound();
    return toFile(a);
  }

  /** Файл по id — после проверки подписи ссылки (доступ проверен при выдаче ссылки). */
  async byId(id: string): Promise<AttachmentFile> {
    const [a] = await this.db.select().from(ticketAttachments).where(eq(ticketAttachments.id, id));
    if (!a) throw notFound();
    return toFile(a);
  }

  /** Удалить запись, если файл не удалось сохранить в хранилище или запись не нужна. */
  async remove(id: string): Promise<void> {
    await this.db.delete(ticketAttachments).where(and(eq(ticketAttachments.id, id), isNull(ticketAttachments.messageId)));
  }

  /** Не приложенные за 24 часа загрузки: строки удаляются, ключи возвращаются, чтобы удалить файлы. */
  async purgeOrphans(now = new Date()): Promise<string[]> {
    const rows = await this.db.delete(ticketAttachments)
      .where(and(isNull(ticketAttachments.messageId), lt(ticketAttachments.createdAt, new Date(now.getTime() - ORPHAN_TTL_MS))))
      .returning({ storageKey: ticketAttachments.storageKey });
    return rows.map((r) => r.storageKey);
  }
}

const toFile = (a: typeof ticketAttachments.$inferSelect): AttachmentFile => ({ id: a.id, storageKey: a.storageKey, fileName: a.fileName, kind: a.kind, sizeBytes: a.sizeBytes });
