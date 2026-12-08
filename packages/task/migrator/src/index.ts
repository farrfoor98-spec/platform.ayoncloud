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
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
