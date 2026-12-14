/**
 * Статусы обращений (spec support → Conversation and statuses, Reopen and auto-close, Staff queue; design, решения 3–4).
 */
import { AppError } from '@ayon/lib-errors';
import type { TicketEvent, TicketStatus } from '@ayon/types';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** Решённое обращение клиент открывает заново своим ответом в течение 14 дней. */
export const TICKET_REOPEN_DAYS = 14;
/** «Ждёт клиента» без ответа 7 дней → «Решено». */
export const TICKET_AUTO_CLOSE_DAYS = 7;
/** Ожидание ответа сотрудника дольше 30 минут подсвечивается и даёт одно напоминание. */
export const TICKET_WAITING_ALERT_MINUTES = 30;

/**
 * Следующий статус. Ответ сотрудника → «Ждёт клиента», сообщение клиента → «В работе» (и решённое открывается заново),
 * заметка статус не меняет. Недопустимый переход (ответ клиента в давно решённом) отсекает canClientReply до вызова.
 */
export function nextTicketStatus(status: TicketStatus, event: TicketEvent): TicketStatus {
  switch (event) {
    case 'client_message': return status === 'new' ? 'new' : 'in_progress';
    case 'staff_reply': return 'waiting_client';
    case 'staff_note': return status;
    case 'staff_resolve': return 'resolved';
    case 'staff_reopen': return status === 'resolved' ? 'in_progress' : status;
    case 'auto_close': return status === 'waiting_client' ? 'resolved' : status;
  }
}

/** Может ли клиент ответить: в нерешённом — всегда, в решённом — 14 дней с момента решения. */
export function canClientReply(status: TicketStatus, resolvedAt: Date | null, now: Date): boolean {
  if (status !== 'resolved') return true;
  if (!resolvedAt) return false;
  return now.getTime() - resolvedAt.getTime() <= TICKET_REOPEN_DAYS * DAY_MS;
}

/** То же, с ошибкой ticket_closed 409 для API. */
export function assertClientCanReply(status: TicketStatus, resolvedAt: Date | null, now: Date): void {
  if (!canClientReply(status, resolvedAt, now)) throw new AppError('ticket_closed', 'ticket_closed', 409);
}

/** Пора ли автозакрытие: «Ждёт клиента» и с последнего ответа сотрудника прошло 7 дней. */
export function isAutoCloseDue(status: TicketStatus, lastStaffReplyAt: Date | null, now: Date): boolean {
  return status === 'waiting_client' && !!lastStaffReplyAt && now.getTime() - lastStaffReplyAt.getTime() >= TICKET_AUTO_CLOSE_DAYS * DAY_MS;
}

/** Ждёт ли обращение ответа сотрудника дольше 30 минут. */
export function isWaitingTooLong(waitingSince: Date | null, now: Date): boolean {
  return !!waitingSince && now.getTime() - waitingSince.getTime() > TICKET_WAITING_ALERT_MINUTES * MINUTE_MS;
}

/** Порог для запросов: всё, что ждёт с этого момента или раньше, — просрочено. */
export const waitingAlertBefore = (now: Date) => new Date(now.getTime() - TICKET_WAITING_ALERT_MINUTES * MINUTE_MS);
export const autoCloseBefore = (now: Date) => new Date(now.getTime() - TICKET_AUTO_CLOSE_DAYS * DAY_MS);
