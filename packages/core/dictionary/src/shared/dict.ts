import type { Locale } from '@ayon/types';

/** Подписи на трёх языках. Record<Enum, …> не даст забыть перевод при добавлении нового значения. */
export type Dict<K extends string> = Record<K, Record<Locale, string>>;

export function label<K extends string>(dict: Dict<K>, key: K, locale: Locale): string {
  return dict[key][locale];
}
