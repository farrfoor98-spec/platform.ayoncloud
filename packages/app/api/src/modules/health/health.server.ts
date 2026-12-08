import { createServer, type Server } from 'node:http';
import type { INestApplicationContext } from '@nestjs/common';
import { EXPECTED_SCHEMA_VERSION, readSchemaVersion, type Db } from '@ayon/db';
import { DB } from '../../composition/tokens';
import { appVersion } from './health.info';

/**
 * GET /healthz для процессов без HTTP (диспетчеры): тот же ответ, что у API.
 * Порт — HEALTH_PORT (по умолчанию 8080), слушает только этот путь.
 */
export function serveHealth(ctx: INestApplicationContext, app: string, pkgDir: string): Server {
  const db = ctx.get<symbol, Db>(DB);
  const info = { app, version: appVersion(pkgDir), commit: process.env.GIT_SHA ?? 'local', expectedSchema: EXPECTED_SCHEMA_VERSION };
  const server = createServer(async (req, res) => {
    if (req.method !== 'GET' || req.url !== '/healthz') { res.writeHead(404).end(); return; }
    let body: Record<string, unknown>;
    let code = 200;
    try {
      const schema = await readSchemaVersion(db);
      if (schema < EXPECTED_SCHEMA_VERSION) code = 503;
      body = { status: code === 200 ? 'ok' : 'schema_outdated', ...info, schema };
    } catch {
      code = 503;
      body = { status: 'db_unavailable', ...info, schema: null };
    }
    res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  return server.listen(Number(process.env.HEALTH_PORT ?? 8080));
}
