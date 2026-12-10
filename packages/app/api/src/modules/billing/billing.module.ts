import { Module } from '@nestjs/common';
import { AdminBillingController, InvoicesController } from './billing.controller';
import { BillingService } from './billing.service';

/** Счета и оплата (change add-manual-billing). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({ controllers: [InvoicesController, AdminBillingController], providers: [BillingService] })
export class BillingModule {}
