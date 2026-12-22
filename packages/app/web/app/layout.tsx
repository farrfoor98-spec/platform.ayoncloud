import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import './globals.css';
import type { ReactNode } from 'react';
import { loadMapRegions } from './_lib/regions';
import { RegionsProvider } from './_lib/regions-context';

export const metadata = { title: 'AYON cloud', description: 'Серверы и домены в Таджикистане' };

/** Регионы для карты грузятся на сервере (revalidate 60 с) и попадают в страницы через RegionsProvider. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const regions = await loadMapRegions();
  return (
    <html lang="ru">
      <body><RegionsProvider regions={regions}>{children}</RegionsProvider></body>
    </html>
  );
}
