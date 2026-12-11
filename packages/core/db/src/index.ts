import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as accounts from './schema/accounts';
import * as catalog from './schema/catalog';
import * as orders from './schema/orders';
import * as billing from './schema/billing';
import * as support from './schema/support';
import * as auth from './schema/auth';
import * as notifications from './schema/notifications';

export const schema = { ...accounts, ...catalog, ...orders, ...billing, ...support, ...auth, ...notifications };
export * from './schema/accounts';
export * from './schema/catalog';
export * from './schema/orders';
export * from './schema/billing';
export * from './schema/support';
export * from './schema/auth';
export * from './schema/notifications';

export * from './schema-version';

export function createDb(url: string) {
  return drizzle(postgres(url, { max: 10 }), { schema });
}
export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
