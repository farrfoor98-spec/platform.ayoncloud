import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import './globals.css';
import type { ReactNode } from 'react';
import { ThemeScript } from '@ayon/ui';

export const metadata = { title: 'AYON cloud · Админ', description: 'Панель сотрудников' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head><ThemeScript /></head>
      <body>{children}</body>
    </html>
  );
}
