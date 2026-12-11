import type { NotificationErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Экран «Уведомления» (change add-notifications). Тексты — из specs/notifications.

export const notificationErrorText: Dict<NotificationErrorCode> = {
  notification_not_found: { ru: 'Событие не найдено', tg: 'Ҳодиса ёфт нашуд', en: 'Event not found' },
};
