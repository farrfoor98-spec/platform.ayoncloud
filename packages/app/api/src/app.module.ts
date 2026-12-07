import { Module } from '@nestjs/common';
import { CoreModule } from './composition/core.module';
import { ProvisioningModule } from './modules/provisioning/provisioning.module';
import { AuthModule } from './modules/auth/auth.module';

/** Модули orders, payments, regions добавляются по OpenSpec-изменениям (openspec/changes). */
@Module({ imports: [CoreModule, ProvisioningModule, AuthModule] })
export class AppModule {}
