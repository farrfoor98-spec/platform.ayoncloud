import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TelegramController } from './telegram.controller';

/** Обновления бота: привязка Telegram по /start <токен> (change add-2fa). */
@Module({ imports: [AuthModule], controllers: [TelegramController] })
export class TelegramModule {}
