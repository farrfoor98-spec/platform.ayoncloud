import { DOMAIN_EXPIRING_DAYS, daysUntil } from '@ayon/domain';
import type { Handler } from './handler.types';

/**
 * Напоминание «{домен} истекает {дата}» за 30/14/3 дня (change add-domain-ordering, spec domains → Expiry reminders).
 * К моменту отправки продление оплачено или новая дата дальше 30 дней («Already renewed»), домен не активен — без письма.
 * Ссылка — на открытый счёт продления, если он есть, иначе на домен.
 */
export const domainExpiring: Handler = async (ev, deps, now = new Date()) => {
  const d = await deps.domain(ev.aggregateId);
  if (!d || d.serviceStatus !== 'active' || !d.expiresAt || d.renewalPaid) return [];
  if (daysUntil(d.expiresAt, now) > DOMAIN_EXPIRING_DAYS) return [];
  const data = { domain: d.fqdn, expiresAt: d.expiresAt, renewPriceDirams: d.renewPrice, domainId: d.domainId, invoiceId: d.openInvoiceId };
  return (await deps.owners(d.accountId)).map((o) => ({ channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'domain-expiring', data }));
};
