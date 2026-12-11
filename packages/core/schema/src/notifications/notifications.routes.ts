import { EventIdParams, FailedNotificationsDto, RetryNotificationDto } from './notifications.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). Доступ — только admin. */
export const notificationsRoutes = {
  'GET /v1/admin/notifications/failed': { response: FailedNotificationsDto },
  /** Вернуть неотправленное событие в очередь; журнал не даст повторить уже ушедшие сообщения. */
  'POST /v1/admin/notifications/:eventId/retry': { params: EventIdParams, response: RetryNotificationDto },
} as const;
