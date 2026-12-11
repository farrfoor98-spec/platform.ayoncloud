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
  // change add-notifications: свои события для уведомлений — событие забирает только один диспетчер
  'provisioning-task-waiting',
  'provisioning-task-overdue',
  'outbox-event-dead',
  // change add-account-profile: письма о смене почты
  'email-change-requested',
  'email-changed',
]);
export type OutboxEventKind = z.infer<typeof OutboxEventKind>;
