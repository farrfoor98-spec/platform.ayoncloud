'use client';
import * as RD from '@radix-ui/react-dialog';
import * as RM from '@radix-ui/react-dropdown-menu';
import * as RT from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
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
        <RD.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-6 shadow-raised">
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
export function Menu({ trigger, label, children, align = 'start' }: { trigger: ReactNode; label?: string; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <RM.Root modal={false}>
      <RM.Trigger asChild>{trigger}</RM.Trigger>
      <RM.Portal>
        <RM.Content aria-label={label} align={align} sideOffset={6}
          className="z-50 flex min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[min(92vw,320px)] flex-col rounded-lg border border-line bg-surface p-1 shadow-raised">
          {children}
        </RM.Content>
      </RM.Portal>
    </RM.Root>
  );
}

/** Пункт меню. selected — текущий вариант (галочка). */
export function MenuItem({ onSelect, selected, children }: { onSelect: () => void; selected?: boolean; children: ReactNode }) {
  return (
    <RM.Item onSelect={onSelect} aria-current={selected || undefined}
      className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-base text-body outline-none data-[highlighted]:bg-subtle">
      <span aria-hidden className="w-4 shrink-0 text-brand">{selected ? '✓' : ''}</span>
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
