'use client';
import * as RD from '@radix-ui/react-dialog';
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
        <RD.Content className="fixed left-1/2 top-1/2 z-50 flex w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl bg-surface p-6 shadow-raised">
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
