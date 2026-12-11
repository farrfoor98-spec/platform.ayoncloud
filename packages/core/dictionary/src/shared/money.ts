import type { Locale } from '@ayon/types';

const WORD: Record<Locale, string> = { ru: 'сомони', tg: 'сомонӣ', en: 'somoni' };
const MINUS = '−';
const NBSP = '\u00A0';

/**
 * Дирамы → «624,15 сомони». Целые суммы без копеек: «14 280 сомони».
 * Разделитель тысяч — неразрывный пробел, знак минуса — U+2212.
 * Один форматтер для кабинета, админки и писем (перенесён из @ayon/ui в change add-notifications; кит его реэкспортирует).
 */
export function formatMoney(dirams: number, locale: Locale = 'ru', opts: { withUnit?: boolean } = {}): string {
  if (!Number.isInteger(dirams)) throw new Error(`formatMoney expects integer dirams, got ${dirams}`);
  const sign = dirams < 0 ? MINUS : '';
  const abs = Math.abs(dirams);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const sep = locale === 'en' ? ',' : NBSP;
  const dec = locale === 'en' ? '.' : ',';
  const wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const num = frac === 0 ? wholeStr : `${wholeStr}${dec}${String(frac).padStart(2, '0')}`;
  return opts.withUnit === false ? `${sign}${num}` : `${sign}${num}${NBSP}${WORD[locale]}`;
}
