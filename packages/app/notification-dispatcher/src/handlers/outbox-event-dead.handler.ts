import { NOTIFICATION_EVENT_KINDS } from '@ayon/repository';
import type { Handler } from './handler.types';

/** Событие ушло в dead letter: сотрудникам — вид события и причина. Payload ставит OutboxRepository.kill. */
export const outboxEventDead: Handler = async (ev) => {
  const p = (ev.payload ?? {}) as { kind?: unknown; error?: unknown };
  const kind = typeof p.kind === 'string' ? p.kind : 'unknown';
  const error = typeof p.error === 'string' && p.error ? p.error : 'причина не указана';
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-event-dead', data: { kind, error, onScreen: (NOTIFICATION_EVENT_KINDS as string[]).includes(kind) } }];
};
