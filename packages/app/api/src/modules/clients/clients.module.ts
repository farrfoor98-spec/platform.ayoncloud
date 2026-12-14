import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientsController } from './clients.controller';

/** «Клиенты» в админке (change add-admin-clients). ClientsRepository отдаёт AuthModule — он нужен и guard'у (@ActiveAccount). */
@Module({ imports: [AuthModule], controllers: [ClientsController] })
export class ClientsModule {}
