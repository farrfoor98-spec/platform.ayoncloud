import type { NotificationsRepository } from '@ayon/repository';
import type { MessageSpec } from '../dispatch/message.types';

/** Событие outbox в том виде, в каком его отдаёт claim. */
export interface NotifyEvent { id: string; kind: string; aggregateId: string; payload: unknown }

/** Чтение данных для писем. Обработчик не отправляет и не пишет — только решает, кому и что (design, решение 3). */
export type HandlerDeps = Pick<NotificationsRepository, 'owners' | 'user' | 'invoice' | 'order' | 'service' | 'task' | 'emailChange' | 'domain' | 'ticket'>;

/** now — для проверок по сроку (напоминания о доменах); в тестах подставляется. */
export type Handler = (ev: NotifyEvent, deps: HandlerDeps, now?: Date) => Promise<MessageSpec[]>;
