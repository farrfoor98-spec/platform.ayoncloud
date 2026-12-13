import { FetchError } from '@ayon/lib-fetcher';

/** field — поле, к которому относится ошибка оформления (шаг мастера); total — новый итог при price_changed (дирамы). */
export interface ApiErrorInfo { status: number; code: string; details?: { fields?: Record<string, string>; retryAfter?: number; field?: string; total?: number; /** ssh_key_duplicate — название уже добавленного ключа */ name?: string; /** dns_record_invalid — почему запись отклонена */ reason?: string; /** registrant_incomplete — каких полей владельца не хватает */ missing?: string[] } }

/** Код ошибки поля, заданный в схеме (`.max(60, { message: 'launch_note_too_long' })`); обычные тексты zod — не коды. */
const FIELD_CODE = /^[a-z][a-z0-9_]*$/;

/** Ошибка zod: тело не прошло схему ещё в браузере (fetcher проверяет body до отправки). */
function isZodError(e: unknown): e is { issues: { path: (string | number)[]; message: string }[] } {
  return !!e && typeof e === 'object' && Array.isArray((e as { issues?: unknown }).issues);
}

/**
 * Код ошибки API ('otp_invalid', …), детали и HTTP-статус; для неожиданных ошибок code = 'unknown'.
 * Тело, не прошедшее схему до отправки, разбирается так же, как ответ API: validation_failed с полями.
 */
export function apiError(e: unknown): ApiErrorInfo {
  if (e instanceof FetchError) {
    const b = (e.body ?? {}) as { code?: string; details?: ApiErrorInfo['details'] };
    return { status: e.status, code: b.code ?? 'unknown', details: b.details };
  }
  if (isZodError(e)) {
    const fields: Record<string, string> = {};
    for (const i of e.issues) fields[i.path.join('.') || '_'] = FIELD_CODE.test(i.message) ? i.message : 'field_required';
    return { status: 400, code: 'validation_failed', details: { fields } };
  }
  return { status: 0, code: 'unknown' };
}
