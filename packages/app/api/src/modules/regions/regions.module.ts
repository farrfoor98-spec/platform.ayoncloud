import { Module } from '@nestjs/common';
import type { Db } from '@ayon/db';
import { RegionsRepository } from '@ayon/repository';
import { DB } from '../../composition/tokens';
import { AdminRegionsController, RegionsController } from './regions.controller';

/** Регионы и дата-центры (change add-regions). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({
  controllers: [RegionsController, AdminRegionsController],
  providers: [{ provide: RegionsRepository, useFactory: (db: Db) => new RegionsRepository(db), inject: [DB] }],
  exports: [RegionsRepository],
})
export class RegionsModule {}
