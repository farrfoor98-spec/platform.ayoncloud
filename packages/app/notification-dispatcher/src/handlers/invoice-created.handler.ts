import { invoiceLabel } from '@ayon/domain';
import type { MessageSpec } from '../dispatch/message.types';
import type { Handler } from './handler.types';

/** Счёт выставлен: письмо владельцам аккаунта и сообщение сотрудникам (бухгалтерия в общей группе). */
export const invoiceCreated: Handler = async (ev, deps) => {
  const inv = await deps.invoice(ev.aggregateId);
  if (!inv) return [];
  const invoice = invoiceLabel(inv.number, inv.createdAt);
  const owners = await deps.owners(inv.accountId);
  const mails: MessageSpec[] = owners.map((o) => ({
    channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'invoice-created',
    data: { invoice, amountDirams: inv.total, orderNumber: inv.orderNumber, dueAt: inv.dueAt, invoiceId: inv.invoiceId },
  }));
  return [...mails, { channel: 'staff_chat', recipient: 'staff', template: 'staff-invoice-created', data: { invoice, amountDirams: inv.total, accountName: inv.accountName } }];
};
