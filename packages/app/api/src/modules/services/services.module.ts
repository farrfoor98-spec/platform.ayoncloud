import { Module } from '@nestjs/common';
import { ProvisioningModule } from '../provisioning/provisioning.module';
import { AdminProvisioningController, ServicesController } from './services.controller';
import { ServicesService } from './services.service';

/** Услуги и очередь выдачи (change add-manual-provisioning). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({ imports: [ProvisioningModule], controllers: [ServicesController, AdminProvisioningController], providers: [ServicesService] })
export class ServicesModule {}
