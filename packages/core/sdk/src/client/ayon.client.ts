import { ApiSchemas } from '@ayon/schema';
import { createFetcher, type Fetcher } from '@ayon/lib-fetcher';

export function createAyonClient(opts: { baseUrl: string; token?: () => string | undefined; accountId?: () => string | undefined }): Fetcher<typeof ApiSchemas> {
  return createFetcher(ApiSchemas, {
    baseUrl: opts.baseUrl,
    headers: () => {
      // X-Requested-With обязателен для изменяющих запросов с cookie (защита от CSRF).
      const h: Record<string, string> = { 'x-requested-with': 'ayon' };
      const t = opts.token?.();
      if (t) h.authorization = `Bearer ${t}`;
      const a = opts.accountId?.();
      if (a) h['x-account-id'] = a;
      return h;
    },
  });
}
export type AyonClient = ReturnType<typeof createAyonClient>;
