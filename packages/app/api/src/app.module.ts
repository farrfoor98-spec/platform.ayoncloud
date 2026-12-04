import { Module } from '@nestjs/common';
import { CoreModule } from './composition/core.module';
import { ProvisioningModule } from './modules/provisioning/provisioning.module';

/** Модули orders, payments, regions, auth добавляются по OpenSpec-изменениям (openspec/changes). */
@Module({ imports: [CoreModule, ProvisioningModule] })
export class AppModule {}
