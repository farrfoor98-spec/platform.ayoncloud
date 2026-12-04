import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'AYON cloud', description: 'Серверы и домены в Таджикистане' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
