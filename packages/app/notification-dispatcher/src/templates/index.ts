import type { MailMessageSpec, Urls } from '../dispatch/message.types';
import type { RenderedMail } from './layout.template';
import { invoiceCreatedMail } from './invoice-created.template';
import { invoiceOverdueMail } from './invoice-overdue.template';
import { orderPaidMail } from './order-paid.template';
import { serviceReadyMail } from './service-ready.template';
import { emailChangeConfirmMail, emailChangeRequestedMail, emailChangedMail } from './email-change.template';
import { domainExpiringMail, domainRegistrationFailedMail, domainRenewingMail } from './domain.template';
import { ticketAutoClosedMail, ticketRepliedMail } from './ticket.template';
import { twoFactorResetMail } from './two-factor.template';

export { renderStaff } from './staff.template';
export { escapeHtml, fitSubject, link, SUBJECT_MAX, type RenderedMail } from './layout.template';

/** Письмо по имени шаблона. */
export function renderMail(m: MailMessageSpec, urls: Urls): RenderedMail {
  switch (m.template) {
    case 'invoice-created': return invoiceCreatedMail(m.data, m.locale, urls);
    case 'order-paid': return orderPaidMail(m.data, m.locale, urls);
    case 'service-ready': return serviceReadyMail(m.data, m.locale, urls);
    case 'invoice-overdue': return invoiceOverdueMail(m.data, m.locale, urls);
    case 'email-change-confirm': return emailChangeConfirmMail(m.data, m.locale, urls);
    case 'email-change-requested': return emailChangeRequestedMail(m.data, m.locale, urls);
    case 'email-changed': return emailChangedMail(m.data, m.locale, urls);
    case 'domain-expiring': return domainExpiringMail(m.data, m.locale, urls);
    case 'domain-renewing': return domainRenewingMail(m.data, m.locale, urls);
    case 'domain-registration-failed': return domainRegistrationFailedMail(m.data, m.locale, urls);
    case 'ticket-replied': return ticketRepliedMail(m.data, m.locale, urls);
    case 'ticket-auto-closed': return ticketAutoClosedMail(m.data, m.locale, urls);
    case 'two-factor-reset': return twoFactorResetMail(m.data, m.locale, urls);
  }
}
