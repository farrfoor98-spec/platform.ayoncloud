import type { TicketStatus } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Поддержка (change add-support-tickets). Названия статусов — из specs/support.

export const ticketStatusLabel: Dict<TicketStatus> = {
  new: { ru: 'Новое', tg: 'Нав', en: 'New' },
  in_progress: { ru: 'В работе', tg: 'Дар кор', en: 'In progress' },
  waiting_client: { ru: 'Ждёт клиента', tg: 'Интизори мизоҷ', en: 'Waiting for client' },
  resolved: { ru: 'Решено', tg: 'Ҳал шуд', en: 'Resolved' },
};
