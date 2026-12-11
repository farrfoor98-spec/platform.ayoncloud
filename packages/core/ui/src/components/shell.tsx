'use client';
import * as RD from '@radix-ui/react-dialog';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
import { t } from '../lib/strings.js';

export interface NavItem { href: string; label: ReactNode; icon?: ReactNode; active?: boolean; badge?: ReactNode; children?: NavItem[] }
export interface NavGroup { title: ReactNode; items: NavItem[] }

function NavLink({ item, nested }: { item: NavItem; nested?: boolean }) {
  return (
    <a href={item.href} aria-current={item.active ? 'page' : undefined}
      className={cn('flex min-h-10 items-center gap-2.5 rounded-md border border-transparent px-2.5 text-base text-body hover:bg-surface',
        nested && 'min-h-9 pl-9 text-sm',
        item.active && 'border-line bg-surface font-semibold text-brand shadow-raised')}>
      {item.icon && <span aria-hidden className="[&_svg]:size-[18px]">{item.icon}</span>}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-warn-soft px-1.5 text-xs font-semibold text-warn-ink">{item.badge}</span>}
    </a>
  );
}

function SidebarBody({ account, groups, footer }: { account?: ReactNode; groups: NavGroup[]; footer?: ReactNode }) {
  return (
    <div className="flex h-full flex-col gap-5 px-3 py-4">
      {account}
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
      {footer && <div className="mt-auto">{footer}</div>}
    </div>
  );
}

/**
 * Каркас приложения: рамка, сайдбар слева; на узком экране сайдбар уходит в выдвижное меню.
 */
export function AppShell({ account, groups, sidebarFooter, children, brand }: {
  account?: ReactNode; groups: NavGroup[]; sidebarFooter?: ReactNode; children: ReactNode; brand?: ReactNode;
}) {
  const locale = useLocale();
  return (
    <div className="min-h-dvh bg-page md:p-7">
      <div className="mx-auto flex min-h-[calc(100dvh-3.5rem)] flex-col overflow-hidden bg-surface md:flex-row md:rounded-2xl md:border md:border-line">
        <div className="flex items-center justify-between border-b border-line px-4 py-2 md:hidden">
          {brand}
          <RD.Root>
            <RD.Trigger className="grid h-10 min-w-10 place-items-center rounded-md border border-line-strong px-3 text-base">{t('menu', locale)}</RD.Trigger>
            <RD.Portal>
              <RD.Overlay className="fixed inset-0 z-40 bg-ink/40" />
              <RD.Content className="fixed inset-y-0 left-0 z-50 w-[min(86vw,300px)] overflow-y-auto bg-subtle">
                <RD.Title className="sr-only">{t('menu', locale)}</RD.Title>
                <SidebarBody account={account} groups={groups} footer={sidebarFooter} />
              </RD.Content>
            </RD.Portal>
          </RD.Root>
        </div>
        <aside className="hidden w-60 shrink-0 border-r border-line bg-subtle md:block">
          <SidebarBody account={account} groups={groups} footer={sidebarFooter} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}

/** Переключатель аккаунта в верхней части сайдбара; с forwardRef — открывает Menu. */
export const AccountSwitcher = forwardRef<HTMLButtonElement, { name: string; subtitle: string; initial: string } & ButtonHTMLAttributes<HTMLButtonElement>>(function AccountSwitcher({ name, subtitle, initial, className, ...p }, ref) {
  return (
    <button ref={ref} type="button" {...p} className={cn('flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left', className)}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-apricot text-base font-semibold text-ink">{initial}</span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-base font-semibold text-ink">{name}</span>
        <span className="truncate text-xs text-muted">{subtitle}</span>
      </span>
    </button>
  );
});
