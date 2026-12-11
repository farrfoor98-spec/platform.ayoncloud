import { z } from 'zod';

/** Коды ошибок экрана «Уведомления» (change add-notifications). Текст для человека — в @ayon/dictionary (notificationErrorText). */
export const NotificationErrorCode = z.enum(['notification_not_found']);
export type NotificationErrorCode = z.infer<typeof NotificationErrorCode>;
