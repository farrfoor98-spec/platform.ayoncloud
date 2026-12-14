import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

/**
 * Версия схемы, которую ожидает код: номер последней миграции (idx в migrations/meta/_journal.json).
 * Поднимается вместе с каждой новой миграцией (`pnpm db:generate`).
 */
export const EXPECTED_SCHEMA_VERSION = 10;

/** Версия схемы в базе: номер последней применённой миграции; -1 — миграций ещё не было. */
export async function readSchemaVersion(db: PostgresJsDatabase<any>): Promise<number> {
  const [{ exists }] = await db.execute<{ exists: boolean }>(sql`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists`);
  if (!exists) return -1;
  const [{ n }] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`);
  return n - 1;
}

/** Отказ запуска на старой схеме (spec delivery «Schema mismatch»): миграции применяются до старта приложений. */
export async function assertSchemaVersion(db: PostgresJsDatabase<any>): Promise<number> {
  const current = await readSchemaVersion(db);
  if (current < EXPECTED_SCHEMA_VERSION) {
    throw new Error(`Схема базы ${current}, нужна ${EXPECTED_SCHEMA_VERSION}: сначала миграции`);
  }
  return current;
}
