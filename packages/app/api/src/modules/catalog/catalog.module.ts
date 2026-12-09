import { Module } from '@nestjs/common';
import type { Db } from '@ayon/db';
import { CatalogRepository } from '@ayon/repository';
import { DB } from '../../composition/tokens';
import { AdminCatalogController, CatalogController } from './catalog.controller';

/** Каталог (change add-catalog-admin). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({
  controllers: [CatalogController, AdminCatalogController],
  providers: [{ provide: CatalogRepository, useFactory: (db: Db) => new CatalogRepository(db), inject: [DB] }],
  exports: [CatalogRepository],
})
export class CatalogModule {}
