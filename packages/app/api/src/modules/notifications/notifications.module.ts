import { Module } from '@nestjs/common';
import { AdminNotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/** Неотправленные уведомления (change add-notifications). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({ controllers: [AdminNotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
