import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { assertNoDevOtpInProduction } from '@ayon/domain';
import { assertSchemaVersion } from '@ayon/db';
import { AppModule } from './app.module';
import { DB } from './composition/tokens';

/** Создаёт приложение API (используется и тестами; тесты могут передать модуль, который импортирует AppModule). */
export async function createApi(root: Type = AppModule) {
  // Тестовый SMS-код 000000 в production — отказ запуска (spec phone-verification).
  assertNoDevOtpInProduction();
  const app = await NestFactory.create<NestExpressApplication>(root, { rawBody: true, logger: ['error', 'warn'] });
  // Старая схема базы — отказ запуска (spec delivery «Schema mismatch»).
  await assertSchemaVersion(app.get(DB));
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  const origins = [process.env.APP_URL, process.env.ADMIN_URL].filter((o): o is string => !!o);
  app.enableCors({ origin: origins, credentials: true, allowedHeaders: ['content-type', 'authorization', 'x-requested-with', 'x-account-id'] });
  return app;
}

if (require.main === module) {
  createApi(AppModule).then((app) => app.listen(process.env.PORT ?? 4000)).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
