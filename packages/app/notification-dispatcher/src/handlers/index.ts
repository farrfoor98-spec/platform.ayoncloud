import type { OutboxEventKind } from '@ayon/types';
import type { Handler } from './handler.types';
import { invoiceCreated } from './invoice-created.handler';
import { invoiceOverdue } from './invoice-overdue.handler';
import { orderPaid } from './order-paid.handler';
import { outboxEventDead } from './outbox-event-dead.handler';
import { provisioningTaskOverdue, provisioningTaskWaiting } from './provisioning-task.handler';
import { serviceProvisioned } from './service-provisioned.handler';
import { emailChangeRequested, emailChanged } from './email-change.handler';
import { domainExpiring } from './domain-expiring.handler';
import { domainRenewing } from './domain-renewing.handler';
import { domainRegistrationFailed } from './domain-registration-failed.handler';
import { ticketAutoClosed, ticketCreated, ticketOverdue, ticketReplied } from './ticket.handler';
import { twoFactorReset } from './two-factor-reset.handler';

export * from './handler.types';

/** Без сообщений: событие без строки в таблице «События и сообщения» (spec → Event to message mapping). */
const none: Handler = async () => [];

/** Таблица «События и сообщения» из design.md. SMS-события обрабатывает sms.ts. */
export const HANDLERS: Partial<Record<OutboxEventKind, Handler>> = {
  'invoice-created': invoiceCreated,
  'order-paid': orderPaid,
  'service-provisioned': serviceProvisioned,
  'invoice-overdue': invoiceOverdue,
  'provisioning-task-waiting': provisioningTaskWaiting,
  'provisioning-task-overdue': provisioningTaskOverdue,
  'outbox-event-dead': outboxEventDead,
  'region-status-changed': none,
  'email-change-requested': emailChangeRequested,
  'email-changed': emailChanged,
  'domain-expiring': domainExpiring,
  'domain-renewing': domainRenewing,
  'domain-registration-failed': domainRegistrationFailed,
  'ticket-created': ticketCreated,
  'ticket-replied': ticketReplied,
  'ticket-overdue': ticketOverdue,
  'ticket-auto-closed': ticketAutoClosed,
  'two-factor-reset': twoFactorReset,
};
