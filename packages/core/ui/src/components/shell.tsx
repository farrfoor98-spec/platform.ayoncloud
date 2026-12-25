'use client';
import * as RD from '@radix-ui/react-dialog';
import { forwardRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
import { KitLink } from '../lib/link.js';
import { PortalContainer } from '../lib/portal.js';
import { t } from '../lib/strings.js';

export interface NavItem { href: string; label: ReactNode; icon?: ReactNode; active?: boolean; badge?: ReactNode; children?: NavItem[] }
export interface NavGroup { title: ReactNode; items: NavItem[] }

function NavLink({ item, nested }: { item: NavItem; nested?: boolean }) {
  return (
    <KitLink href={item.href} aria-current={item.active ? 'page' : undefined}
      className={cn('flex min-h-10 items-center gap-2.5 rounded-md border border-transparent px-2.5 text-base text-body hover:bg-surface',
        nested && 'min-h-9 pl-9 text-sm',
        item.active && 'border-line bg-surface font-semibold text-brand shadow-raised')}>
      {item.icon && <span aria-hidden className="[&_svg]:size-[18px]">{item.icon}</span>}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-warn-soft px-1.5 text-xs font-semibold text-warn-ink">{item.badge}</span>}
    </KitLink>
  );
}

function SidebarBody({ brand, footer, account, groups }: { brand?: ReactNode; footer?: ReactNode; account?: ReactNode; groups: NavGroup[] }) {
  return (
    <div className="flex min-h-full flex-col gap-5 px-3 py-4">
      {brand && <div className="flex min-h-9 items-center px-2.5">{brand}</div>}
      {groups.map((g, i) => (
        <nav key={i} aria-label={typeof g.title === 'string' ? g.title : undefined} className="flex flex-col gap-0.5">
          <span className="px-2.5 pb-1.5 text-xs text-muted">{g.title}</span>
          {g.items.map((it, j) => (
            <div key={j} className="flex flex-col gap-0.5">
              <NavLink item={it} />
              {it.children?.map((c, k) => <NavLink key={k} item={c} nested />)}
            </div>
          ))}
        </nav>
      ))}
      {(footer || account) && <div className="mt-auto flex flex-col gap-2">{footer}{account}</div>}
    </div>
  );
}

/**
 * Каркас приложения на всё окно: слева закреплённый сайдбар (логотип, меню, аккаунт внизу), справа содержимое.
 * На узком экране сверху полоса с логотипом, сайдбар уходит в выдвижное меню.
 */
export function AppShell({ account, footer, groups, children, brand }: {
  /** footer — строка над аккаунтом (ThemeSwitch). */
  account?: ReactNode; footer?: ReactNode; groups: NavGroup[]; children: ReactNode; brand?: ReactNode;
}) {
  const locale = useLocale();
  const [drawer, setDrawer] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div data-app-shell className="flex min-h-dvh flex-col bg-surface md:flex-row">
      <div className="flex items-center justify-between border-b border-line px-4 py-2 md:hidden">
        {brand}
        <RD.Root open={open} onOpenChange={setOpen}>
          <RD.Trigger className="grid h-10 min-w-10 place-items-center rounded-md border border-line-strong px-3 text-base">{t('menu', locale)}</RD.Trigger>
          <RD.Portal>
            <RD.Overlay className="fixed inset-0 z-40 bg-scrim" />
            {/* Esc при открытом меню аккаунта закрывает только его */}
              <RD.Content ref={setDrawer} onEscapeKeyDown={(e) => { if (drawer?.querySelector('[role=menu]')) e.preventDefault(); }}
                onClick={(e) => { if ((e.target as Element).closest('a')) setOpen(false); }}
                className="fixed inset-y-0 left-0 z-50 w-[min(86vw,300px)] overflow-y-auto bg-subtle">
              <RD.Title className="sr-only">{t('menu', locale)}</RD.Title>
              <PortalContainer.Provider value={drawer}><SidebarBody brand={brand} footer={footer} account={account} groups={groups} /></PortalContainer.Provider>
            </RD.Content>
          </RD.Portal>
        </RD.Root>
      </div>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 overflow-y-auto border-r border-line bg-subtle md:block">
        <SidebarBody brand={brand} footer={footer} account={account} groups={groups} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

/** Аккаунт внизу сайдбара; с forwardRef — открывает Menu (side="top"). */
export const AccountSwitcher = forwardRef<HTMLButtonElement, { name: string; subtitle: string; initial: string } & ButtonHTMLAttributes<HTMLButtonElement>>(function AccountSwitcher({ name, subtitle, initial, className, ...p }, ref) {
  return (
    <button ref={ref} type="button" {...p} className={cn('flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left', className)}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-avatar text-base font-semibold text-avatar-ink">{initial}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base font-semibold text-ink">{name}</span>
        <span className="truncate text-xs text-muted">{subtitle}</span>
      </span>
      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-muted"><path d="m8 9 4-4 4 4M8 15l4 4 4-4" /></svg>
    </button>
  );
});
