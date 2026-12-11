import type { Locale, OutboxEventKind } from '@ayon/types';

/** Виды событий, которые забирает notification-dispatcher. Их dead-события видны на экране «Уведомления». */
export const NOTIFICATION_EVENT_KINDS: OutboxEventKind[] = [
  'invoice-created', 'order-paid', 'service-provisioned', 'invoice-overdue',
  'provisioning-task-waiting', 'provisioning-task-overdue', 'outbox-event-dead', 'region-status-changed',
  'sms-otp-requested', 'account-review-returned',
  'email-change-requested', 'email-changed', // change add-account-profile
];

export type NotificationChannel = 'email' | 'staff_chat';

/** Ключ одной отправки: событие × канал × получатель (`user:<uuid>` или `staff`). */
export interface DeliveryKey { eventId: string; eventKind: OutboxEventKind; channel: NotificationChannel; recipient: string }

/** Получатель письма. Email читается только для отправки и в журнал не пишется. */
export interface MailRecipient { userId: string; email: string; locale: Locale }

export interface InvoiceInfo { invoiceId: string; number: number; createdAt: Date; total: number; dueAt: Date | null; status: 'open' | 'paid' | 'void'; accountId: string; accountName: string; orderNumber: number | null }
export interface OrderInfo { orderId: string; number: number; accountId: string }
export interface ServiceInfo { serviceId: string; name: string; ipv4: string | null; accountId: string }
export interface TaskInfo { taskId: string; state: string; dueAt: Date | null; serviceName: string; planName: string; regionName: string | null }

export interface FailedNotification {
  eventId: string;
  kind: OutboxEventKind;
  aggregateId: string;
  accountName: string | null;
  attempts: number;
  error: string | null;
  deadAt: Date;
}
