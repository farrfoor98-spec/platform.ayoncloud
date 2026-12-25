/**
 * Тёмная тема: атрибут data-theme="dark" на <html>, значения — в styles/tokens.css.
 * Выбор хранится в localStorage этого браузера; без выбора — светлая.
 */
const KEY = 'ayon.theme';

/** Скрипт для ThemeScript: ставит тему до первой отрисовки, без светлой вспышки. */
export const themeScript = `try{if(localStorage.getItem('${KEY}')==='dark')document.documentElement.dataset.theme='dark'}catch{}`;

export const isDark = () => document.documentElement.dataset.theme === 'dark';

export function setDark(dark: boolean) {
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* приватный режим: тема действует до перезагрузки */ }
}

/** Переключателей на странице два (сайдбар и меню на телефоне), поэтому источник — сам атрибут. */
export function subscribeTheme(onChange: () => void) {
  const o = new MutationObserver(onChange);
  o.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => o.disconnect();
}
