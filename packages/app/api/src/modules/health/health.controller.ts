/** Проверка здоровья для выкладки (spec delivery «Health check and rollback»). Без входа, без персональных данных. */
import { Controller, HttpStatus, Inject, Res } from '@nestjs/common';
import { ServiceRoute } from '../../contract';
import type { Response } from 'express';
import { EXPECTED_SCHEMA_VERSION, readSchemaVersion, type Db } from '@ayon/db';
import { DB } from '../../composition/tokens';
import { Public } from '../auth/auth.guard';
import { appVersion } from './health.info';

@Controller()
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Public() @ServiceRoute('GET', '/healthz')
  async get(@Res({ passthrough: true }) res: Response) {
    const info = { app: 'api', version: appVersion(), commit: process.env.GIT_SHA ?? 'local', expectedSchema: EXPECTED_SCHEMA_VERSION };
    try {
      const schema = await readSchemaVersion(this.db);
      const ok = schema >= EXPECTED_SCHEMA_VERSION;
      if (!ok) res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: ok ? 'ok' : 'schema_outdated', ...info, schema };
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'db_unavailable', ...info, schema: null };
    }
  }
}
