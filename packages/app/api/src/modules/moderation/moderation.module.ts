import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountProfileController, AdminReviewsController } from './moderation.controller';

/** Проверка данных аккаунта модератором (spec account-moderation). ModerationRepository даёт AuthModule. */
@Module({
  imports: [AuthModule],
  controllers: [AccountProfileController, AdminReviewsController],
})
export class ModerationModule {}
