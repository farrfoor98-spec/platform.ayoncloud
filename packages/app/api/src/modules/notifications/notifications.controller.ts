/**
 * Экран «Уведомления» в админке (change add-notifications, spec notifications → Admin retries failed notifications).
 * Только администратор; остальные сотрудники получают 403 «Недостаточно прав».
 */
import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { EventIdParams } from '@ayon/schema';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { NotificationsService } from './notifications.service';

@Controller('v1/admin/notifications')
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Staff('admin') @Get('failed')
  failed() {
    return this.notifications.failed();
  }

  @Staff('admin') @Post(':eventId/retry') @HttpCode(200)
  retry(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.notifications.retry(parse(EventIdParams, params).eventId, a.userId);
  }
}
