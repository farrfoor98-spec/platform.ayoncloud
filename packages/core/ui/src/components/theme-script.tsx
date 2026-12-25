'use client';
import { themeScript } from '../lib/theme.js';

/**
 * Ставит тему до первой отрисовки. Место — <head> корневого layout, у <html> нужен suppressHydrationWarning.
 * В браузере type="text/plain": React предупреждает о <script>, который отрисован на клиенте (guide preventing-flash-before-hydration).
 */
export function ThemeScript() {
  return <script type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeScript }} />;
}
