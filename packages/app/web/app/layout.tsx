import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import './globals.css';
import type { ReactNode } from 'react';
import { ThemeScript } from '@ayon/ui';
import { loadMapRegions } from './_lib/regions';
import { RegionsProvider } from './_lib/regions-context';

export const metadata = { title: 'AYON cloud', description: 'Серверы и домены в Таджикистане' };

/** Регионы для карты грузятся на сервере (revalidate 60 с) и попадают в страницы через RegionsProvider. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const regions = await loadMapRegions();
  return (
    <html lang="ru" suppressHydrationWarning>
      <head><ThemeScript /></head>
      <body><RegionsProvider regions={regions}>{children}</RegionsProvider></body>
    </html>
  );
}
