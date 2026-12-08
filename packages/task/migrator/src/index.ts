/**
 * Единственный компонент, который меняет схему базы в staging и production.
 * Приложения при старте сверяют EXPECTED_SCHEMA_VERSION и отказываются работать на старой схеме.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { join } from 'node:path';

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  await migrate(drizzle(client), { migrationsFolder: join(__dirname, '..', 'migrations') });
  await client.end();
}
// Только текст ошибки: его последние строки уходят в сообщение «миграция не прошла» (infra/staging/deploy.sh).
// У ошибок подключения (AggregateError, ECONNREFUSED) message бывает пустым — тогда код и адрес.
function describe(e: unknown): string {
  const first = e instanceof AggregateError && e.errors.length ? e.errors[0] : e;
  if (!(first instanceof Error)) return String(first);
  const x = first as Error & { code?: string; address?: string; port?: number };
  return x.message || [x.code, x.address && `${x.address}:${x.port}`].filter(Boolean).join(' ') || String(first);
}
async function run() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL не задан');
  await main();
}
run().catch((e) => { console.error(`Миграции: ${describe(e)}`); process.exit(1); });
