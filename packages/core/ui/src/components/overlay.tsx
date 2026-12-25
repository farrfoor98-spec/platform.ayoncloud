'use client';
import * as RD from '@radix-ui/react-dialog';
import * as RM from '@radix-ui/react-dropdown-menu';
import * as RT from '@radix-ui/react-tooltip';
import { useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
import { usePortalContainer } from '../lib/portal.js';
import { t } from '../lib/strings.js';

/** Модальное окно: фокус внутри, Esc закрывает, фокус возвращается на кнопку-открыватель (Radix). */
export function Dialog({ trigger, title, description, children, footer, open, onOpenChange }: {
  trigger?: ReactNode; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; open?: boolean; onOpenChange?: (o: boolean) => void;
}) {
  const locale = useLocale();
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RD.Trigger asChild>{trigger}</RD.Trigger>}
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-40 bg-ink/40" />
        <RD.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-6 shadow-overlay">
          <RD.Title className="text-xl font-semibold text-ink">{title}</RD.Title>
          {description && <RD.Description className="text-base text-muted">{description}</RD.Description>}
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
          <RD.Close aria-label={t('close', locale)} className="absolute right-3 top-3 grid size-10 place-items-center rounded-md text-muted hover:bg-subtle">✕</RD.Close>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

/**
 * Выпадающее меню (Radix Dropdown Menu): стрелки двигают выбор, Enter выбирает, Esc закрывает и возвращает фокус на кнопку.
 * trigger — кнопка с forwardRef (Button, AccountSwitcher).
 */
export function Menu({ trigger, label, children, align = 'start', side = 'bottom' }: { trigger: ReactNode; label?: string; children: ReactNode; align?: 'start' | 'end'; side?: 'top' | 'bottom' }) {
  const container = usePortalContainer();
  const [open, setOpen] = useState(false);
  return (
    <RM.Root modal={false} open={open} onOpenChange={setOpen}>
      <RM.Trigger asChild>{trigger}</RM.Trigger>
      <RM.Portal container={container}>
        <RM.Content aria-label={label} align={align} side={side} sideOffset={6}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
          className="z-50 flex min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[min(92vw,320px)] flex-col rounded-lg border border-line bg-surface p-1.5 shadow-overlay">
          {children}
        </RM.Content>
      </RM.Portal>
    </RM.Root>
  );
}

/** Шапка меню аккаунта: кто вошёл. */
export function MenuHeader({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <RM.Label className="mb-1 flex flex-col gap-0.5 border-b border-line px-2.5 pb-2.5 pt-2">
      <span className="truncate text-base font-semibold text-ink">{title}</span>
      {subtitle && <span className="truncate text-xs text-muted">{subtitle}</span>}
    </RM.Label>
  );
}

/** Пункт меню. selected — текущий вариант (галочка), icon — вместо галочки, tone="danger" — «Выйти», «Удалить». */
export function MenuItem({ onSelect, selected, icon, tone, children }: { onSelect: () => void; selected?: boolean; icon?: ReactNode; tone?: 'danger'; children: ReactNode }) {
  return (
    <RM.Item onSelect={onSelect} aria-current={selected || undefined}
      className={cn('flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-base outline-none data-[highlighted]:bg-subtle', tone === 'danger' ? 'text-bad-ink' : 'text-body')}>
      <span aria-hidden className={cn('w-4.5 shrink-0 [&_svg]:size-4.5', !tone && !icon && 'text-brand')}>{icon ?? (selected ? '✓' : '')}</span>
      <span className="flex min-w-0 flex-1 items-center justify-between gap-2">{children}</span>
    </RM.Item>
  );
}

export function MenuSeparator() {
  return <RM.Separator className="my-1 h-px bg-line" />;
}

export function Tooltip({ content, children, className }: { content: ReactNode; children: ReactNode; className?: string }) {
  return (
    <RT.Provider delayDuration={300}>
      <RT.Root>
        <RT.Trigger asChild>{children}</RT.Trigger>
        <RT.Portal>
          <RT.Content sideOffset={6} className={cn('z-50 max-w-64 rounded-md bg-navy px-3 py-2 text-sm text-white', className)}>{content}</RT.Content>
        </RT.Portal>
      </RT.Root>
    </RT.Provider>
  );
}
