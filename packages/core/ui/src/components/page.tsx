import type { ReactNode } from 'react';
import type { Locale } from '@ayon/types';
import { KitLink } from '../lib/link.js';
import { t } from '../lib/strings.js';

export function Breadcrumbs({ items, locale = 'ru' }: { items: { label: ReactNode; href?: string }[]; locale?: Locale }) {
  return (
    <nav aria-label={t('breadcrumbs', locale)}>
      <ol className="flex flex-wrap items-center gap-2 text-sm text-muted">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden>/</span>}
            {it.href ? <KitLink href={it.href} className="hover:text-ink">{it.label}</KitLink> : <span aria-current="page" className="text-ink">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-72 flex-1 flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="text-base text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Содержимое страницы внутри AppShell. footer прилипает к низу (мастер, корзина). */
export function PageBody({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 md:px-8 md:pb-8">{children}</main>
      {footer}
    </>
  );
}
