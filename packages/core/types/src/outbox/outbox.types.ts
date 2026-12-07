import { z } from 'zod';

/** Виды событий outbox. Новое событие = новая строка здесь + обработчик в диспетчере. */
export const OutboxEventKind = z.enum([
  'order-paid',
  'provisioning-task-created',
  'service-provisioned',
  'service-provisioning-failed',
  'invoice-created',
  'invoice-overdue',
  'region-status-changed',
  'sms-otp-requested',
  'account-review-returned',
]);
export type OutboxEventKind = z.infer<typeof OutboxEventKind>;
