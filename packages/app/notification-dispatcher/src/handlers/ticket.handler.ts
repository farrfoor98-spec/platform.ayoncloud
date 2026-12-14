import type { MailRecipient, TicketInfo } from '@ayon/repository';
import type { MessageSpec } from '../dispatch/message.types';
import type { Handler, HandlerDeps } from './handler.types';

/**
 * Обращения (change add-support-tickets, design решение 11). В сообщения идут только номер, тема и аккаунт —
 * текст сообщений и вложения не читаются вовсе.
 */

const staffData = (t: TicketInfo) => ({ number: t.number, subject: t.subject, accountName: t.accountName });

/** Кому письмо: автору обращения; если автора нет — владельцам аккаунта. */
async function clientRecipients(t: TicketInfo, deps: HandlerDeps): Promise<MailRecipient[]> {
  return t.author ? [t.author] : deps.owners(t.accountId);
}

/** Новое обращение → Telegram «Новое обращение №…: тема — аккаунт». */
export const ticketCreated: Handler = async (ev, deps) => {
  const t = await deps.ticket(ev.aggregateId);
  return t ? [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-ticket-created', data: staffData(t) }] : [];
};

/** Ответ сотрудника → письмо автору «Ответ по обращению №…»; ответ клиента → Telegram. Заметки событий не ставят. */
export const ticketReplied: Handler = async (ev, deps) => {
  const t = await deps.ticket(ev.aggregateId);
  if (!t) return [];
  const byStaff = (ev.payload as { byStaff?: unknown } | null)?.byStaff === true;
  if (!byStaff) return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-ticket-replied', data: staffData(t) }];
  return (await clientRecipients(t, deps)).map((r): MessageSpec => ({
    channel: 'email', recipient: `user:${r.userId}`, to: r.email, locale: r.locale, template: 'ticket-replied', data: { number: t.number, subject: t.subject },
  }));
};

/** Ждёт ответа дольше 30 минут → Telegram «Обращение №… ждёт ответа N мин». Уже отвеченное к моменту отправки — без сообщения. */
export const ticketOverdue: Handler = async (ev, deps, now = new Date()) => {
  const t = await deps.ticket(ev.aggregateId);
  if (!t || !t.waitingSince || t.status === 'resolved' || t.status === 'waiting_client') return [];
  const waitingMinutes = Math.max(0, Math.floor((now.getTime() - t.waitingSince.getTime()) / 60_000));
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-ticket-overdue', data: { ...staffData(t), waitingMinutes } }];
};

/** Автозакрытие через 7 дней молчания клиента → письмо «Обращение №… закрыто». */
export const ticketAutoClosed: Handler = async (ev, deps) => {
  const t = await deps.ticket(ev.aggregateId);
  if (!t) return [];
  return (await clientRecipients(t, deps)).map((r): MessageSpec => ({
    channel: 'email', recipient: `user:${r.userId}`, to: r.email, locale: r.locale, template: 'ticket-auto-closed', data: { number: t.number, subject: t.subject },
  }));
};
