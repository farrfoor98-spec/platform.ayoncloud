'use client';
/** Клиент API кабинета: cookie сессии ставит API (HttpOnly), здесь токенов нет. */
import { apiError, createAyonClient } from '@ayon/sdk';
import { authError } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
/**
 * Выбранный аккаунт (design add-account-profile, решение 6) уходит в X-Account-Id каждого запроса.
 * Задаёт его только кабинет после проверки по me.accounts: до этого запросы идут без заголовка.
 */
let selectedAccountId: string | undefined;
export function selectAccount(id: string | undefined) { selectedAccountId = id; }
export const ayon = createAyonClient({ baseUrl: API_URL, accountId: () => selectedAccountId });
export const LOCALE: Locale = 'ru';

/** Текст ошибки формы и ошибки по полям — из словаря по коду API. */
export function formError(e: unknown, locale: Locale = LOCALE): { code: string; message: string; fields: Record<string, string>; retryAfter?: number; status: number } {
  const info = apiError(e);
  const fields: Record<string, string> = {};
  for (const [k, code] of Object.entries(info.details?.fields ?? {})) fields[k] = authError(code, locale);
  const retryAfter = info.details?.retryAfter;
  const time = retryAfter ? `${Math.floor(retryAfter / 60)}:${String(retryAfter % 60).padStart(2, '0')}` : '';
  return { code: info.code, message: authError(info.code, locale, { time }), fields, retryAfter, status: info.status };
}

/** «3 дня назад» для «Изменён {ago}». */
export function ago(d: Date, locale: Locale = LOCALE): string {
  const sec = (d.getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale === 'tg' ? 'tg' : locale, { numeric: 'auto' });
  for (const [unit, s] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]] as const) {
    if (Math.abs(sec) >= s) return rtf.format(Math.round(sec / s), unit);
  }
  return rtf.format(0, 'minute');
}
