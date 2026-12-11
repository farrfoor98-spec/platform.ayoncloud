import { pgTable, text, uuid, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_common';

/**
 * Журнал отправок уведомлений (change add-notifications, решение 2): одно событие — не больше одного сообщения
 * на получателя и канал. Строка живёт дольше события outbox — повтор «Отправить снова» видит, что уже ушло.
 * recipient — `user:<uuid>` или `staff`, не email и не телефон; текст письма не хранится.
 */
export const notificationLog = pgTable('notification_log', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  eventKind: text('event_kind').notNull(),            // OutboxEventKind
  channel: text('channel', { enum: ['email', 'staff_chat'] }).notNull(),
  recipient: text('recipient').notNull(),
  status: text('status', { enum: ['sending', 'sent', 'failed'] }).notNull().default('sending'),
  providerMessageId: text('provider_message_id'),
  error: text('error'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  oncePerRecipient: uniqueIndex('notification_log_event_channel_recipient_uq').on(t.eventId, t.channel, t.recipient),
}));
