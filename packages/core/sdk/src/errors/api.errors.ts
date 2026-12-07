import { FetchError } from '@ayon/lib-fetcher';

export interface ApiErrorInfo { status: number; code: string; details?: { fields?: Record<string, string>; retryAfter?: number } }

/** Код ошибки API ('otp_invalid', …), детали и HTTP-статус; для неожиданных ошибок code = 'unknown'. */
export function apiError(e: unknown): ApiErrorInfo {
  if (e instanceof FetchError) {
    const b = (e.body ?? {}) as { code?: string; details?: ApiErrorInfo['details'] };
    return { status: e.status, code: b.code ?? 'unknown', details: b.details };
  }
  return { status: 0, code: 'unknown' };
}
