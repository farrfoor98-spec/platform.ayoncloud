import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { type Db, accountMembers, accounts, auditLog, domains, emailChanges, invoices, notificationLog, orders, outboxEvents, plans, provisioningTasks, regions, services, tickets, users } from '@ayon/db';
import { displayFqdn } from '@ayon/domain';
import { Locale } from '@ayon/types';
import type { EmailChangeMail } from '../accounts/accounts.types';
import type { DeliveryKey, DomainInfo, FailedNotification, InvoiceInfo, MailRecipient, OrderInfo, ServiceInfo, TaskInfo, TicketInfo } from './notifications.types';
import { NOTIFICATION_EVENT_KINDS } from './notifications.types';

/**
 * Журнал отправок и данные для писем (change add-notifications).
 * «Не более одного раза»: перед отправкой begin() — строка (событие, канал, получатель); уже `sent` — не отправлять.
 */
export class NotificationsRepository {
  /** crypto нужен только для emailChange — расшифровать токен ссылки подтверждения. */
  constructor(private readonly db: Db, private readonly crypto?: FieldCrypto) {}

  /** true — отправлять; false — это сообщение уже ушло (повтор события). */
  async begin(k: DeliveryKey): Promise<boolean> {
    await this.db.insert(notificationLog)
      .values({ eventId: k.eventId, eventKind: k.eventKind, channel: k.channel, recipient: k.recipient, status: 'sending' })
      .onConflictDoNothing();
    const [row] = await this.db.select({ status: notificationLog.status }).from(notificationLog).where(this.key(k));
    return row?.status !== 'sent';
  }

  async markSent(k: DeliveryKey, providerMessageId: string) {
    await this.db.update(notificationLog)
      .set({ status: 'sent', providerMessageId, error: null, sentAt: new Date(), updatedAt: new Date() })
      .where(this.key(k));
  }

  async markFailed(k: DeliveryKey, error: string) {
    await this.db.update(notificationLog)
      .set({ status: 'failed', error: error.slice(0, 2000), updatedAt: new Date() })
      .where(this.key(k));
  }

  private key(k: DeliveryKey) {
    return and(eq(notificationLog.eventId, k.eventId), eq(notificationLog.channel, k.channel), eq(notificationLog.recipient, k.recipient));
  }

  // --- неотправленные (экран «Уведомления»)

  /** Dead-события диспетчера уведомлений, новые сверху, с названием аккаунта, к которому относится событие. */
  async listFailed(limit = 200): Promise<FailedNotification[]> {
    const rows = await this.db.execute(sql`
      SELECT e.id AS "eventId", e.kind, e.aggregate_id AS "aggregateId", e.attempts, e.last_error AS error, e.dead_at AS "deadAt",
        COALESCE(ai.name, ao.name, asv.name, at.name) AS "accountName"
      FROM outbox_events e
      LEFT JOIN invoices i ON e.kind IN ('invoice-created', 'invoice-overdue') AND i.id::text = e.aggregate_id
      LEFT JOIN accounts ai ON ai.id = i.account_id
      LEFT JOIN orders o ON e.kind = 'order-paid' AND o.id::text = e.aggregate_id
      LEFT JOIN accounts ao ON ao.id = o.account_id
      LEFT JOIN services s ON e.kind = 'service-provisioned' AND s.id::text = e.aggregate_id
      LEFT JOIN accounts asv ON asv.id = s.account_id
      LEFT JOIN provisioning_tasks t ON e.kind IN ('provisioning-task-waiting', 'provisioning-task-overdue') AND t.id::text = e.aggregate_id
      LEFT JOIN services ts ON ts.id = t.service_id
      LEFT JOIN accounts at ON at.id = ts.account_id
      WHERE e.dead_at IS NOT NULL AND e.kind IN ${NOTIFICATION_EVENT_KINDS}
      ORDER BY e.dead_at DESC
      LIMIT ${limit}`);
    return (rows as unknown as FailedNotification[]).map((r) => ({ ...r, deadAt: new Date(r.deadAt) }));
  }

  /**
   * «Отправить снова»: событие возвращается в очередь с нулевым счётчиком попыток. Журнал не даст повторить уже ушедшие сообщения.
   * false — события нет или оно уже не в dead letter.
   */
  async retry(eventId: string, actorId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(outboxEvents)
        .set({ attempts: 0, deadAt: null, claimedUntil: null, availableAt: new Date() })
        .where(and(eq(outboxEvents.id, eventId), isNotNull(outboxEvents.deadAt), inArray(outboxEvents.kind, NOTIFICATION_EVENT_KINDS)))
        .returning({ id: outboxEvents.id, kind: outboxEvents.kind });
      if (!row) return false;
      await tx.insert(auditLog).values({ actorId, action: 'notification.retry', entity: 'outbox_event', entityId: row.id, meta: { kind: row.kind } });
      return true;
    });
  }

  // --- данные для писем и сообщений

  /** Смена почты (change add-account-profile): адреса, токен для ссылки и язык пользователя. */
  async emailChange(id: string): Promise<EmailChangeMail | null> {
    if (!this.crypto) throw new Error('NotificationsRepository: FieldCrypto is required for emailChange');
    const [r] = await this.db.select({
      userId: emailChanges.userId, oldEmail: emailChanges.oldEmail, newEmail: emailChanges.newEmail, token: emailChanges.tokenEncrypted,
      expiresAt: emailChanges.expiresAt, locale: users.locale,
    }).from(emailChanges).innerJoin(users, eq(users.id, emailChanges.userId)).where(eq(emailChanges.id, id)).limit(1);
    if (!r) return null;
    return { ...r, token: this.crypto.decrypt(r.token), locale: Locale.safeParse(r.locale).success ? (r.locale as EmailChangeMail['locale']) : 'ru' };
  }

  /** Сам пользователь с почтой и языком — письма о его входе (change add-2fa: сброс второго фактора). */
  async user(userId: string): Promise<MailRecipient | null> {
    const [r] = await this.db.select({ userId: users.id, email: users.email, locale: users.locale }).from(users).where(eq(users.id, userId)).limit(1);
    return r ? { ...r, locale: Locale.safeParse(r.locale).success ? (r.locale as MailRecipient['locale']) : 'ru' } : null;
  }

  /** Владельцы аккаунта с почтой и языком. */
  async owners(accountId: string): Promise<MailRecipient[]> {
    const rows = await this.db.select({ userId: users.id, email: users.email, locale: users.locale })
      .from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId))
      .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.role, 'owner')));
    return rows.map((r) => ({ ...r, locale: Locale.safeParse(r.locale).success ? (r.locale as MailRecipient['locale']) : 'ru' }));
  }

  async invoice(invoiceId: string): Promise<InvoiceInfo | null> {
    const [r] = await this.db.select({
      invoiceId: invoices.id, number: invoices.number, createdAt: invoices.createdAt, total: invoices.total, dueAt: invoices.dueAt,
      status: invoices.status, accountId: invoices.accountId, accountName: accounts.name, orderNumber: orders.number,
    }).from(invoices)
      .innerJoin(accounts, eq(accounts.id, invoices.accountId))
      .leftJoin(orders, eq(orders.id, invoices.orderId))
      .where(eq(invoices.id, invoiceId));
    return r ?? null;
  }

  async order(orderId: string): Promise<OrderInfo | null> {
    const [r] = await this.db.select({ orderId: orders.id, number: orders.number, accountId: orders.accountId }).from(orders).where(eq(orders.id, orderId));
    return r ?? null;
  }

  async service(serviceId: string): Promise<ServiceInfo | null> {
    const [r] = await this.db.select({ serviceId: services.id, name: services.name, ipv4: services.ipv4, accountId: services.accountId })
      .from(services).where(eq(services.id, serviceId));
    return r ?? null;
  }

  async task(taskId: string): Promise<TaskInfo | null> {
    const [r] = await this.db.select({
      taskId: provisioningTasks.id, state: provisioningTasks.state, dueAt: provisioningTasks.dueAt,
      serviceName: services.name, planName: plans.name, regionName: regions.name, action: provisioningTasks.action, serviceKind: services.kind,
    }).from(provisioningTasks)
      .innerJoin(services, eq(services.id, provisioningTasks.serviceId))
      .innerJoin(plans, eq(plans.id, services.planId))
      .leftJoin(regions, eq(regions.id, services.regionId))
      .where(eq(provisioningTasks.id, taskId));
    return r ?? null;
  }

  /** Обращение (add-support-tickets). Автор — тот, кто создал; если его нет (старые строки) — null, письмо уйдёт владельцам. */
  async ticket(ticketId: string): Promise<TicketInfo | null> {
    const [r] = await this.db.select({
      ticketId: tickets.id, number: tickets.number, subject: tickets.subject, accountId: tickets.accountId, accountName: accounts.name,
      status: tickets.status, waitingSince: tickets.waitingSince, userId: users.id, email: users.email, locale: users.locale,
    }).from(tickets)
      .innerJoin(accounts, eq(accounts.id, tickets.accountId))
      .leftJoin(users, eq(users.id, tickets.createdBy))
      .where(eq(tickets.id, ticketId));
    if (!r) return null;
    const author = r.userId && r.email
      ? { userId: r.userId, email: r.email, locale: Locale.safeParse(r.locale).success ? (r.locale as MailRecipient['locale']) : 'ru' as const }
      : null;
    return { ticketId: r.ticketId, number: r.number, subject: r.subject, accountId: r.accountId, accountName: r.accountName, status: r.status, waitingSince: r.waitingSince, author };
  }

  async domain(domainId: string): Promise<DomainInfo | null> {
    const [r] = await this.db.select({
      domainId: domains.id, fqdn: domains.fqdn, accountId: services.accountId, serviceStatus: services.status, expiresAt: domains.expiresAt,
      renewPrice: services.renewPrice, serviceId: services.id,
    }).from(domains).innerJoin(services, eq(services.id, domains.serviceId)).where(eq(domains.id, domainId));
    if (!r) return null;
    const renewals = r.expiresAt
      ? await this.db.select({ id: invoices.id, status: invoices.status }).from(invoices)
        .where(and(eq(invoices.serviceId, r.serviceId), eq(invoices.kind, 'renewal'), eq(invoices.periodEnd, r.expiresAt)))
      : [];
    return {
      domainId: r.domainId, fqdn: displayFqdn(r.fqdn), accountId: r.accountId, serviceStatus: r.serviceStatus, expiresAt: r.expiresAt, renewPrice: r.renewPrice,
      renewalPaid: renewals.some((i) => i.status === 'paid'), openInvoiceId: renewals.find((i) => i.status === 'open')?.id ?? null,
    };
  }
}
