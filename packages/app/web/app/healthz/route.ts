// Проверка здоровья для выкладки (spec delivery «Health check and rollback»). В базу кабинет не ходит — версии схемы нет.
import pkg from '../../package.json';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok', app: 'web', version: pkg.version, commit: process.env.GIT_SHA ?? 'local', schema: null });
}
