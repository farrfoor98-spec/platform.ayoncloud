import { and, asc, desc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { type Db, type Tx, accounts, services, ticketAttachments, ticketMessages, tickets, users } from '@ayon/db';
import { AppError } from '@ayon/lib-errors';
import { assertClientCanReply, autoCloseBefore, canClientReply, nextTicketStatus, waitingAlertBefore } from '@ayon/domain';
import type { TicketStatus } from '@ayon/types';
import { OutboxRepository } from '../outbox';
import { AttachmentsRepository } from './attachments.repository';
import type {
  ClientTicketListItem, ClientTicketMessage, ClientTicketView, CreateTicketInput, QueueFilter, StaffQueueItem, StaffTicketMessage, StaffTicketView,
  StaffUpdateInput, TicketAttachmentItem, TicketAuthorRole,
} from './support.types';

const notFound = () => new AppError('ticket_not_found', 'ticket_not_found', 404);
const STAFF_ASSIGNABLE = ['engineer', 'admin'] as const;
type TicketRow = typeof tickets.$inferSelect;

/**
 * Обращения в поддержку (change add-support-tickets, spec support).
 * Клиенту — только обращения его аккаунта и только сообщения с is_internal = false: условие стоит в запросе, а не в фильтре после.
 * Каждое изменение статуса и событие outbox — в одной транзакции под FOR UPDATE на обращении.
 */
export class TicketsRepository {
  constructor(private readonly db: Db) {}

  // ---------------------------------------------------------------- клиент

  async listForClient(accountId: string): Promise<ClientTicketListItem[]> {
    const rows = await this.db.select({ t: tickets, svc: { id: services.id, name: services.name } }).from(tickets)
      .leftJoin(services, eq(services.id, tickets.serviceId))
      .where(eq(tickets.accountId, accountId)).orderBy(desc(tickets.updatedAt));
    return rows.map((r) => clientListItem(r.t, r.svc));
  }

  async getForClient(accountId: string, number: number, now = new Date()): Promise<ClientTicketView> {
    const [r] = await this.db.select({ t: tickets, svc: { id: services.id, name: services.name } }).from(tickets)
      .leftJoin(services, eq(services.id, tickets.serviceId))
      .where(and(eq(tickets.accountId, accountId), eq(tickets.number, number)));
    if (!r) throw notFound();
    const messages = (await this.messages(r.t.id, false)).map(({ internal: _internal, ...m }) => ({ ...m, author: clientSideAuthor(m.author) }));
    return { ...clientListItem(r.t, r.svc), resolvedAt: r.t.resolvedAt, canReply: canClientReply(r.t.status, r.t.resolvedAt, now), messages };
  }

  /** Новое обращение: статус «Новое», ждём ответа с этого момента, событие ticket-created. */
  async create(input: CreateTicketInput, now = new Date()): Promise<{ id: string; number: number }> {
    return this.db.transaction(async (tx) => {
      if (input.serviceId) {
        const [svc] = await tx.select({ id: services.id }).from(services).where(and(eq(services.id, input.serviceId), eq(services.accountId, input.accountId)));
        if (!svc) throw new AppError('ticket_service_invalid', 'ticket_service_invalid', 422, { fields: { serviceId: 'ticket_service_invalid' } });
      }
      const [t] = await tx.insert(tickets).values({
        accountId: input.accountId, serviceId: input.serviceId, createdBy: input.userId, subject: input.subject,
        status: 'new', waitingSince: now, createdAt: now, updatedAt: now,
      }).returning({ id: tickets.id, number: tickets.number });
      const [m] = await tx.insert(ticketMessages).values({ ticketId: t!.id, authorId: input.userId, body: input.text, createdAt: now }).returning({ id: ticketMessages.id });
      await AttachmentsRepository.bindIn(tx, input.attachmentIds, input.userId, m!.id);
      await OutboxRepository.enqueue(tx, 'ticket-created', t!.id, { ticketId: t!.id });
      return t!;
    });
  }

  /** Ответ клиента: «В работе» (решённое не больше 14 дней назад открывается заново), ждём сотрудника, событие ticket-replied. */
  async clientReply(accountId: string, userId: string, number: number, text: string, attachmentIds: string[], now = new Date()): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(tickets).where(and(eq(tickets.accountId, accountId), eq(tickets.number, number))).for('update');
      if (!t) throw notFound();
      assertClientCanReply(t.status, t.resolvedAt, now);
      const [m] = await tx.insert(ticketMessages).values({ ticketId: t.id, authorId: userId, body: text, createdAt: now }).returning({ id: ticketMessages.id });
      await AttachmentsRepository.bindIn(tx, attachmentIds, userId, m!.id);
      await tx.update(tickets).set({
        status: nextTicketStatus(t.status, 'client_message'),
        resolvedAt: null,
        waitingSince: t.waitingSince ?? now,
        updatedAt: now,
      }).where(eq(tickets.id, t.id));
      await OutboxRepository.enqueue(tx, 'ticket-replied', t.id, { ticketId: t.id, messageId: m!.id, byStaff: false });
    });
  }

  // ---------------------------------------------------------------- сотрудник

  /** Очередь: сначала «Новое», затем по времени ожидания (дольше ждущие выше), без ожидания — по обновлению. */
  async queue(filter: QueueFilter = 'open'): Promise<StaffQueueItem[]> {
    const where = filter === 'open' ? ne(tickets.status, 'resolved') : eq(tickets.status, filter);
    const rows = await this.db.select({ t: tickets, accountName: accounts.name, assigneeName: users.fullName }).from(tickets)
      .innerJoin(accounts, eq(accounts.id, tickets.accountId))
      .leftJoin(users, eq(users.id, tickets.assigneeId))
      .where(where)
      .orderBy(desc(sql`${tickets.status} = 'new'`), sql`${tickets.waitingSince} ASC NULLS LAST`, desc(tickets.updatedAt))
      .limit(500);
    return rows.map((r) => staffQueueItem(r.t, r.accountName, r.assigneeName));
  }

  async getForStaff(number: number): Promise<StaffTicketView> {
    const [r] = await this.db.select({ t: tickets, accountName: accounts.name, assigneeName: users.fullName, svc: { id: services.id, name: services.name } }).from(tickets)
      .innerJoin(accounts, eq(accounts.id, tickets.accountId))
      .leftJoin(users, eq(users.id, tickets.assigneeId))
      .leftJoin(services, eq(services.id, tickets.serviceId))
      .where(eq(tickets.number, number));
    if (!r) throw notFound();
    return { ...staffQueueItem(r.t, r.accountName, r.assigneeName), service: r.svc?.id ? r.svc : null, resolvedAt: r.t.resolvedAt, messages: await this.messages(r.t.id, true) };
  }

  /**
   * Сообщение сотрудника. Заметка статус и ожидание не трогает и событий не ставит.
   * Ответ клиенту: «Ждёт клиента», ожидание и напоминание сбрасываются, событие ticket-replied (письмо клиенту).
   */
  async staffMessage(number: number, userId: string, text: string, internal: boolean, attachmentIds: string[], now = new Date()): Promise<void> {
    await this.db.transaction(async (tx) => {
      const t = await lockByNumber(tx, number);
      const [m] = await tx.insert(ticketMessages).values({ ticketId: t.id, authorId: userId, body: text, isInternal: internal, createdAt: now }).returning({ id: ticketMessages.id });
      await AttachmentsRepository.bindIn(tx, attachmentIds, userId, m!.id);
      if (internal) {
        await tx.update(tickets).set({ updatedAt: now }).where(eq(tickets.id, t.id));
        return;
      }
      await tx.update(tickets).set({
        status: nextTicketStatus(t.status, 'staff_reply'), resolvedAt: null, waitingSince: null, overdueNotifiedAt: null, lastStaffReplyAt: now, updatedAt: now,
      }).where(eq(tickets.id, t.id));
      await OutboxRepository.enqueue(tx, 'ticket-replied', t.id, { ticketId: t.id, messageId: m!.id, byStaff: true });
    });
  }

  /** «Решено» / «Вернуть в работу» и назначение. Назначить можно только инженера или администратора. */
  async staffUpdate(number: number, input: StaffUpdateInput, now = new Date()): Promise<void> {
    await this.db.transaction(async (tx) => {
      const t = await lockByNumber(tx, number);
      const set: Partial<TicketRow> = { updatedAt: now };
      if (input.assigneeId !== undefined) {
        if (input.assigneeId !== null) {
          const [u] = await tx.select({ id: users.id }).from(users)
            .where(and(eq(users.id, input.assigneeId), inArray(users.role, [...STAFF_ASSIGNABLE]), isNull(users.blockedAt)));
          if (!u) throw new AppError('assignee_invalid', 'assignee_invalid', 422, { fields: { assigneeId: 'assignee_invalid' } });
        }
        set.assigneeId = input.assigneeId;
      }
      if (input.status === 'resolved' && t.status !== 'resolved') {
        Object.assign(set, { status: nextTicketStatus(t.status, 'staff_resolve'), resolvedAt: now, waitingSince: null, overdueNotifiedAt: null });
      } else if (input.status === 'in_progress' && t.status === 'resolved') {
        Object.assign(set, { status: nextTicketStatus(t.status, 'staff_reopen'), resolvedAt: null });
      }
      await tx.update(tickets).set(set).where(eq(tickets.id, t.id));
    });
  }

  /** Кого можно назначить: инженеры и администраторы. */
  async assignees(): Promise<{ id: string; fullName: string; role: string }[]> {
    return this.db.select({ id: users.id, fullName: users.fullName, role: users.role }).from(users)
      .where(and(inArray(users.role, [...STAFF_ASSIGNABLE]), isNull(users.blockedAt))).orderBy(asc(users.fullName));
  }

  // ---------------------------------------------------------------- сроки (цикл просрочек notification-dispatcher)

  /** Ждут ответа сотрудника дольше 30 минут и ещё без напоминания → ticket-overdue, по одному на ожидание. */
  async markOverdueTickets(now = new Date()): Promise<number> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(tickets).set({ overdueNotifiedAt: now })
        .where(and(inArray(tickets.status, ['new', 'in_progress']), lte(tickets.waitingSince, waitingAlertBefore(now)), isNull(tickets.overdueNotifiedAt)))
        .returning({ id: tickets.id });
      for (const r of rows) await OutboxRepository.enqueue(tx, 'ticket-overdue', r.id, { ticketId: r.id });
      return rows.length;
    });
  }

  /** «Ждёт клиента» 7 дней с ответа сотрудника → «Решено» и письмо клиенту (ticket-auto-closed). */
  async autoCloseTickets(now = new Date()): Promise<number> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(tickets).set({ status: 'resolved', resolvedAt: now, updatedAt: now })
        .where(and(eq(tickets.status, 'waiting_client'), lte(tickets.lastStaffReplyAt, autoCloseBefore(now))))
        .returning({ id: tickets.id });
      for (const r of rows) await OutboxRepository.enqueue(tx, 'ticket-auto-closed', r.id, { ticketId: r.id });
      return rows.length;
    });
  }

  // ---------------------------------------------------------------- внутреннее

  /** Сообщения с авторами и вложениями. withInternal = false — заметки отсекаются в запросе. */
  private async messages(ticketId: string, withInternal: boolean): Promise<StaffTicketMessage[]> {
    const where = withInternal ? eq(ticketMessages.ticketId, ticketId) : and(eq(ticketMessages.ticketId, ticketId), eq(ticketMessages.isInternal, false));
    const rows = await this.db.select({ m: ticketMessages, name: users.fullName, role: users.role }).from(ticketMessages)
      .innerJoin(users, eq(users.id, ticketMessages.authorId))
      .where(where).orderBy(asc(ticketMessages.createdAt));
    const ids = rows.map((r) => r.m.id);
    const files = ids.length
      ? await this.db.select({ messageId: ticketAttachments.messageId, id: ticketAttachments.id, fileName: ticketAttachments.fileName, kind: ticketAttachments.kind, sizeBytes: ticketAttachments.sizeBytes })
        .from(ticketAttachments).where(inArray(ticketAttachments.messageId, ids)).orderBy(asc(ticketAttachments.createdAt))
      : [];
    const byMessage = new Map<string, TicketAttachmentItem[]>();
    for (const { messageId, ...f } of files) byMessage.set(messageId!, [...(byMessage.get(messageId!) ?? []), f]);
    return rows.map((r) => ({
      id: r.m.id, body: r.m.body, createdAt: r.m.createdAt, internal: r.m.isInternal,
      author: { userId: r.m.authorId, name: r.name, role: r.role as TicketAuthorRole },
      attachments: byMessage.get(r.m.id) ?? [],
    }));
  }
}

async function lockByNumber(tx: Tx, number: number): Promise<TicketRow> {
  const [t] = await tx.select().from(tickets).where(eq(tickets.number, number)).for('update');
  if (!t) throw notFound();
  return t;
}

/** Клиенту сотрудник виден по имени (первое слово ФИО) и должности. */
function clientSideAuthor(a: ClientTicketMessage['author']): ClientTicketMessage['author'] {
  return a.role === 'client' ? a : { ...a, name: a.name.trim().split(/\s+/)[0] ?? a.name };
}

function clientListItem(t: TicketRow, svc: { id: string | null; name: string | null } | null): ClientTicketListItem {
  return {
    id: t.id, number: t.number, subject: t.subject, status: t.status as TicketStatus,
    service: svc?.id ? { id: svc.id, name: svc.name! } : null, createdAt: t.createdAt, updatedAt: t.updatedAt,
  };
}

function staffQueueItem(t: TicketRow, accountName: string, assigneeName: string | null): StaffQueueItem {
  return {
    id: t.id, number: t.number, subject: t.subject, status: t.status as TicketStatus,
    account: { id: t.accountId, name: accountName },
    assignee: t.assigneeId ? { id: t.assigneeId, fullName: assigneeName ?? '' } : null,
    waitingSince: t.waitingSince, createdAt: t.createdAt, updatedAt: t.updatedAt,
  };
}

