import type { Locale } from '@ayon/types';

/** Служебные подписи кита. Таджикский требует вычитки носителем (design.md → Open Questions). */
export const uiStrings = {
  show: { ru: 'Показать', tg: 'Нишон додан', en: 'Show' },
  hide: { ru: 'Скрыть', tg: 'Пинҳон кардан', en: 'Hide' },
  copy: { ru: 'Скопировать', tg: 'Нусхабардорӣ', en: 'Copy' },
  copied: { ru: 'Скопировано', tg: 'Нусха гирифта шуд', en: 'Copied' },
  back: { ru: 'Назад', tg: 'Бозгашт', en: 'Back' },
  next: { ru: 'Далее', tg: 'Минбаъд', en: 'Next' },
  stepOf: { ru: 'Шаг {n} из {m}', tg: 'Қадами {n} аз {m}', en: 'Step {n} of {m}' },
  menu: { ru: 'Меню', tg: 'Меню', en: 'Menu' },
  close: { ru: 'Закрыть', tg: 'Пӯшидан', en: 'Close' },
  loading: { ru: 'Загрузка…', tg: 'Бор шуда истодааст…', en: 'Loading…' },
  regionsOnMap: { ru: 'Регионы на карте', tg: 'Минтақаҳо дар харита', en: 'Regions on the map' },
  breadcrumbs: { ru: 'Навигация', tg: 'Роҳнамо', en: 'Breadcrumbs' },
} satisfies Record<string, Record<Locale, string>>;

export type UiStringKey = keyof typeof uiStrings;

export function t(key: UiStringKey, locale: Locale, vars: Record<string, string | number> = {}): string {
  return uiStrings[key][locale].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}
