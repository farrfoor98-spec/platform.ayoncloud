/**
 * @ayon/sdk — типизированный клиент API AYON cloud.
 * Им пользуются web и admin, а на этапе 2 — мобильное приложение, CLI и реселлеры.
 *   const ayon = createAyonClient({ baseUrl: 'https://api.ayon…' });
 *   const services = await ayon('GET /v1/services', {});
 * В браузере сессия — cookie HttpOnly (credentials: 'include'); на сервере Next.js передайте её в token().
 */
import { ApiSchemas } from '@ayon/schema';
import { createFetcher, FetchError } from '@ayon/lib-fetcher';

export function createAyonClient(opts: { baseUrl: string; token?: () => string | undefined; accountId?: () => string | undefined }) {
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

export interface ApiErrorInfo { status: number; code: string; details?: { fields?: Record<string, string>; retryAfter?: number } }

/** Код ошибки API ('otp_invalid', …), детали и HTTP-статус; для неожиданных ошибок code = 'unknown'. */
export function apiError(e: unknown): ApiErrorInfo {
  if (e instanceof FetchError) {
    const b = (e.body ?? {}) as { code?: string; details?: ApiErrorInfo['details'] };
    return { status: e.status, code: b.code ?? 'unknown', details: b.details };
  }
  return { status: 0, code: 'unknown' };
}
export { ApiSchemas, FetchError };
