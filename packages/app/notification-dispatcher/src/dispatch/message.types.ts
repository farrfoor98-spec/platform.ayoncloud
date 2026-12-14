import type { Locale } from '@ayon/types';

/** Данные шаблонов. Только то, что показывается в письме: ни паролей, ни логинов, ни телефонов, ни реквизитов. */
export interface MailTemplates {
  'invoice-created': { invoice: string; amountDirams: number; orderNumber: number | null; dueAt: Date | null; invoiceId: string };
  'order-paid': { invoice: string; orderNumber: number };
  'service-ready': { serverName: string; ipv4: string | null; serviceId: string };
  'invoice-overdue': { invoice: string; amountDirams: number; dueAt: Date; invoiceId: string };
  // change add-account-profile. token — одноразовая ссылка подтверждения: единственное исключение из «No secrets in messages» (design, решение 1).
  'email-change-confirm': { newEmail: string; token: string; expiresAt: Date };
  'email-change-requested': { maskedEmail: string };
  'email-changed': { maskedEmail: string };
  // change add-domain-ordering. Имя, дата, суммы в дирамах и id для ссылки — данных владельца нет.
  'domain-expiring': { domain: string; expiresAt: Date; renewPriceDirams: number | null; domainId: string; invoiceId: string | null };
  'domain-renewing': { domain: string; amountDirams: number; domainId: string };
  'domain-registration-failed': { domain: string; amountDirams: number };
  // change add-support-tickets. Номер и тема — текста сообщений нет.
  'ticket-replied': { number: number; subject: string };
  'ticket-auto-closed': { number: number; subject: string };
  // change add-2fa. Без данных: ни причины, ни имени администратора.
  'two-factor-reset': Record<string, never>;
}
export interface StaffTemplates {
  'staff-invoice-created': { invoice: string; amountDirams: number; accountName: string };
  /** domain — задача по домену (add-domain-ordering): тип задачи и имя вместо тарифа и региона. */
  'staff-task-waiting': { planName: string; regionName: string | null; dueAt: Date | null; domain?: StaffDomainTask };
  'staff-task-overdue': { planName: string; regionName: string | null; dueAt: Date | null; domain?: StaffDomainTask };
  'staff-event-dead': { kind: string; error: string; onScreen: boolean };
  // change add-support-tickets
  'staff-ticket-created': StaffTicket;
  'staff-ticket-replied': StaffTicket;
  'staff-ticket-overdue': StaffTicket & { waitingMinutes: number };
}
export interface StaffTicket { number: number; subject: string; accountName: string }
export interface StaffDomainTask { kind: 'register' | 'renew' | 'nameservers'; fqdn: string }
export type MailTemplateName = keyof MailTemplates;
export type StaffTemplateName = keyof StaffTemplates;

export type MailMessageSpec = { [K in MailTemplateName]: { channel: 'email'; recipient: `user:${string}`; to: string; locale: Locale; template: K; data: MailTemplates[K] } }[MailTemplateName];
export type StaffMessageSpec = { [K in StaffTemplateName]: { channel: 'staff_chat'; recipient: 'staff'; template: K; data: StaffTemplates[K] } }[StaffTemplateName];
/** Сообщение, которое вернул обработчик. Отправляет общий цикл (design add-notifications, решение 3). */
export type MessageSpec = MailMessageSpec | StaffMessageSpec;

/** Адреса кабинета и админки — единственный источник ссылок (spec notifications → Links only to AYON). */
export interface Urls { app: string; admin: string }
