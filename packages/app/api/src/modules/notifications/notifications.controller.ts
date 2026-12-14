/**
 * Экран «Уведомления» в админке (change add-notifications, spec notifications → Admin retries failed notifications).
 * Только администратор; остальные сотрудники получают 403 «Недостаточно прав».
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';

import { NotificationsService } from './notifications.service';

@Controller()
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Staff('admin') @Route('GET /v1/admin/notifications/failed')
  failed() {
    return this.notifications.failed();
  }

  @Staff('admin') @Route('POST /v1/admin/notifications/:eventId/retry') @HttpCode(200)
  retry(@In() i: RouteIn<'POST /v1/admin/notifications/:eventId/retry'>, @Auth() a: AuthContext) {
    return this.notifications.retry(i.params.eventId, a.userId);
  }
}
