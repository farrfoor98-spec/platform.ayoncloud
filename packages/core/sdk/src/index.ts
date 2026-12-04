/**
 * @ayon/sdk — типизированный клиент API AYON cloud.
 * Им пользуются web и admin, а на этапе 2 — мобильное приложение, CLI и реселлеры.
 *   const ayon = createAyonClient({ baseUrl: 'https://api.ayon…' });
 *   const services = await ayon('GET /v1/services', {});
 */
import { ApiSchemas } from '@ayon/schema';
import { createFetcher } from '@ayon/lib-fetcher';

export function createAyonClient(opts: { baseUrl: string; token?: () => string | undefined }) {
  return createFetcher(ApiSchemas, {
    baseUrl: opts.baseUrl,
    headers: () => { const t = opts.token?.(); return t ? { authorization: `Bearer ${t}` } : ({} as Record<string, string>); },
  });
}
export type AyonClient = ReturnType<typeof createAyonClient>;
export { ApiSchemas };
