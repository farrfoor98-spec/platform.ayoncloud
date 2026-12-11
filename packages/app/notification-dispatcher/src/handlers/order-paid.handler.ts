import { invoiceLabel } from '@ayon/domain';
import type { Handler } from './handler.types';

/** Оплата подтверждена: письмо «Оплата получена» владельцам аккаунта. aggregateId — заказ, payload.invoiceId — счёт. */
export const orderPaid: Handler = async (ev, deps) => {
  const order = await deps.order(ev.aggregateId);
  const invoiceId = (ev.payload as { invoiceId?: unknown } | null)?.invoiceId;
  const inv = typeof invoiceId === 'string' ? await deps.invoice(invoiceId) : null;
  if (!order || !inv) return [];
  const invoice = invoiceLabel(inv.number, inv.createdAt);
  return (await deps.owners(order.accountId)).map((o) => ({
    channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'order-paid',
    data: { invoice, orderNumber: order.number },
  }));
};
