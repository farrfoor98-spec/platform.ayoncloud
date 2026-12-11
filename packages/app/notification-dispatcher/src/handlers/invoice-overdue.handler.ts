import { invoiceLabel } from '@ayon/domain';
import type { Handler } from './handler.types';

/** Срок оплаты прошёл: напоминание владельцам. Оплаченный или отменённый к моменту отправки счёт — без письма. */
export const invoiceOverdue: Handler = async (ev, deps) => {
  const inv = await deps.invoice(ev.aggregateId);
  if (!inv || inv.status !== 'open' || !inv.dueAt) return [];
  const invoice = invoiceLabel(inv.number, inv.createdAt);
  const dueAt = inv.dueAt;
  return (await deps.owners(inv.accountId)).map((o) => ({
    channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'invoice-overdue',
    data: { invoice, amountDirams: inv.total, dueAt, invoiceId: inv.invoiceId },
  }));
};
