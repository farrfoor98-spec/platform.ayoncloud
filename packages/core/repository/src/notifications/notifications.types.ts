import type { Locale, OutboxEventKind } from '@ayon/types';

/** Виды событий, которые забирает notification-dispatcher. Их dead-события видны на экране «Уведомления». */
export const NOTIFICATION_EVENT_KINDS: OutboxEventKind[] = [
  'invoice-created', 'order-paid', 'service-provisioned', 'invoice-overdue',
  'provisioning-task-waiting', 'provisioning-task-overdue', 'outbox-event-dead', 'region-status-changed',
  'sms-otp-requested', 'account-review-returned',
  'email-change-requested', 'email-changed', // change add-account-profile
  'domain-expiring', 'domain-renewing', 'domain-registration-failed', // change add-domain-ordering
  'ticket-created', 'ticket-replied', 'ticket-overdue', 'ticket-auto-closed', // change add-support-tickets
];

export type NotificationChannel = 'email' | 'staff_chat';

/** Ключ одной отправки: событие × канал × получатель (`user:<uuid>` или `staff`). */
export interface DeliveryKey { eventId: string; eventKind: OutboxEventKind; channel: NotificationChannel; recipient: string }

/** Получатель письма. Email читается только для отправки и в журнал не пишется. */
export interface MailRecipient { userId: string; email: string; locale: Locale }

export interface InvoiceInfo { invoiceId: string; number: number; createdAt: Date; total: number; dueAt: Date | null; status: 'open' | 'paid' | 'void'; accountId: string; accountName: string; orderNumber: number | null }
export interface OrderInfo { orderId: string; number: number; accountId: string }
export interface ServiceInfo { serviceId: string; name: string; ipv4: string | null; accountId: string }
/** action и serviceKind — чтобы в Telegram у доменов был тип задачи (add-domain-ordering); serviceName у домена — его имя. */
export interface TaskInfo { taskId: string; state: string; dueAt: Date | null; serviceName: string; planName: string; regionName: string | null; action: string; serviceKind: string }

/**
 * Домен для писем (add-domain-ordering): имя, дата, цена продления и состояние продления. Данных владельца нет.
 * renewalPaid — оплачено продление текущего срока; openInvoiceId — открытый счёт на него.
 */
export interface DomainInfo {
  domainId: string; fqdn: string; accountId: string; serviceStatus: string; expiresAt: Date | null; renewPrice: number | null;
  renewalPaid: boolean; openInvoiceId: string | null;
}

/**
 * Обращение для сообщений (add-support-tickets): номер, тема, аккаунт, состояние ожидания и автор (кому письмо).
 * Текста сообщений здесь нет — в письма и Telegram он не попадает.
 */
export interface TicketInfo {
  ticketId: string; number: number; subject: string; accountId: string; accountName: string; status: string;
  waitingSince: Date | null; author: MailRecipient | null;
}

export interface FailedNotification {
  eventId: string;
  kind: OutboxEventKind;
  aggregateId: string;
  accountName: string | null;
  attempts: number;
  error: string | null;
  deadAt: Date;
}
