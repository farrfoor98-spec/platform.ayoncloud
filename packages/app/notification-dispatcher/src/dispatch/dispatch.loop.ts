/**
 * Общий цикл отправки (change add-notifications, решения 2–4): обработчик → журнал → рендер → порт.
 * Событие завершается, только когда все его сообщения ушли; уже ушедшие при повторе пропускаются по журналу.
 * Временная ошибка → повтор outbox с паузой; все ошибки постоянные → сразу dead letter.
 */
import { isPermanentChannelError, type MailGateway, type StaffChatGateway } from '@ayon/domain';
import type { DeliveryKey, NotificationsRepository } from '@ayon/repository';
import type { OutboxEventKind } from '@ayon/types';
import { HANDLERS, type HandlerDeps, type NotifyEvent } from '../handlers';
import { renderMail, renderStaff } from '../templates';
import type { MessageSpec, Urls } from './message.types';

export interface DispatchDeps {
  log: Pick<NotificationsRepository, 'begin' | 'markSent' | 'markFailed'>;
  data: HandlerDeps;
  mail: MailGateway;
  staffChat: StaffChatGateway;
  urls: Urls;
  now?: () => Date;
}

export type DispatchResult =
  | { outcome: 'done'; sent: number; skipped: number }
  | { outcome: 'retry' | 'dead'; error: string };

/** Нет обработчика — нечего отправлять. */
export function hasHandler(kind: string): boolean {
  return kind in HANDLERS;
}

export async function dispatchEvent(ev: NotifyEvent & { kind: OutboxEventKind }, d: DispatchDeps): Promise<DispatchResult> {
  const handler = HANDLERS[ev.kind];
  if (!handler) return { outcome: 'done', sent: 0, skipped: 0 };
  const messages = await handler(ev, d.data);
  let sent = 0;
  let skipped = 0;
  const errors: { message: string; permanent: boolean }[] = [];
  for (const m of messages) {
    const key: DeliveryKey = { eventId: ev.id, eventKind: ev.kind, channel: m.channel, recipient: m.recipient };
    if (!(await d.log.begin(key))) { skipped++; continue; }
    try {
      const { messageId } = await send(m, d);
      await d.log.markSent(key, messageId);
      sent++;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await d.log.markFailed(key, message);
      errors.push({ message: `${m.channel}: ${message}`, permanent: isPermanentChannelError(e) });
    }
  }
  if (errors.length === 0) return { outcome: 'done', sent, skipped };
  const error = errors.map((e) => e.message).join('; ');
  return { outcome: errors.every((e) => e.permanent) ? 'dead' : 'retry', error };
}

function send(m: MessageSpec, d: DispatchDeps): Promise<{ messageId: string }> {
  if (m.channel === 'staff_chat') return d.staffChat.send({ text: renderStaff(m, d.urls, d.now?.() ?? new Date()) });
  const { subject, html, text } = renderMail(m, d.urls);
  return d.mail.send({ to: m.to, subject, html, text });
}
