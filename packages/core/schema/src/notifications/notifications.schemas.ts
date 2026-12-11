import { z } from 'zod';
import { OutboxEventKind } from '@ayon/types';

/** Экран «Уведомления» (change add-notifications, spec notifications → Admin retries failed notifications). Текста писем и адресов нет. */
export const FailedNotificationDto = z.object({
  eventId: z.string().uuid(),
  kind: OutboxEventKind,
  aggregateId: z.string(),
  accountName: z.string().nullable(),
  attempts: z.number().int(),
  error: z.string().nullable(),
  deadAt: z.string().datetime(),
});
export type FailedNotificationDto = z.infer<typeof FailedNotificationDto>;

export const FailedNotificationsDto = z.object({ items: z.array(FailedNotificationDto) });
export type FailedNotificationsDto = z.infer<typeof FailedNotificationsDto>;

export const EventIdParams = z.object({ eventId: z.string().uuid() });
export const RetryNotificationDto = z.object({ ok: z.literal(true) });
