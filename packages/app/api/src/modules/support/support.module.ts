import { Module } from '@nestjs/common';
import { TicketsController } from './tickets.controller';
import { AdminTicketsController } from './admin-tickets.controller';
import { AttachmentsController } from './attachments.controller';
import { SupportService } from './support.service';

/** Обращения в поддержку и вложения (change add-support-tickets). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({ controllers: [TicketsController, AdminTicketsController, AttachmentsController], providers: [SupportService], exports: [SupportService] })
export class SupportModule {}
