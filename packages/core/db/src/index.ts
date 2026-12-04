import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as accounts from './schema/accounts';
import * as catalog from './schema/catalog';
import * as orders from './schema/orders';
import * as billing from './schema/billing';
import * as support from './schema/support';

export const schema = { ...accounts, ...catalog, ...orders, ...billing, ...support };
export * from './schema/accounts';
export * from './schema/catalog';
export * from './schema/orders';
export * from './schema/billing';
export * from './schema/support';

/** Версия схемы, которую ожидает код. Приложения отказываются стартовать на более старой базе. */
export const EXPECTED_SCHEMA_VERSION = 1;

export function createDb(url: string) {
  return drizzle(postgres(url, { max: 10 }), { schema });
}
export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
