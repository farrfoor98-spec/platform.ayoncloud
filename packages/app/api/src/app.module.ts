import { Module } from '@nestjs/common';
import { CoreModule } from './composition/core.module';
import { ContractModule } from './contract';
import { ProvisioningModule } from './modules/provisioning/provisioning.module';
import { AuthModule } from './modules/auth/auth.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { RegionsModule } from './modules/regions/regions.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { OrdersModule } from './modules/orders/orders.module';
import { BillingModule } from './modules/billing/billing.module';
import { ServicesModule } from './modules/services/services.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { HealthModule } from './modules/health/health.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { DomainsModule } from './modules/domains/domains.module';
import { SupportModule } from './modules/support/support.module';
import { ClientsModule } from './modules/clients/clients.module';
import { TelegramModule } from './modules/telegram/telegram.module';

@Module({ imports: [CoreModule, ContractModule, ProvisioningModule, AuthModule, ModerationModule, RegionsModule, CatalogModule, OrdersModule, BillingModule, ServicesModule, NotificationsModule, AccountsModule, DomainsModule, SupportModule, ClientsModule, TelegramModule, HealthModule] })
export class AppModule {}
