'use client';
import * as RG from '@radix-ui/react-radio-group';
import * as RTabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export interface Choice { value: string; label: ReactNode; description?: ReactNode; aside?: ReactNode; disabled?: boolean }

/** Выбор одного варианта карточками: тарифы, способы оплаты, регионы. Стрелки и пробел — из Radix. */
export function RadioCardGroup({ label, items, value, onValueChange, columns = 'auto', className }: {
  label: string; items: Choice[]; value: string; onValueChange: (v: string) => void; columns?: 'auto' | 'list'; className?: string;
}) {
  return (
    <RG.Root aria-label={label} value={value} onValueChange={onValueChange}
      className={cn(columns === 'list' ? 'flex flex-col gap-2' : 'grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr))]', className)}>
      {items.map((it) => (
        <RG.Item key={it.value} value={it.value} disabled={it.disabled}
          className="group flex min-h-16 items-start gap-3 rounded-lg border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-60 data-[state=checked]:border-brand data-[state=checked]:bg-brand-soft">
          <span aria-hidden className="mt-0.5 size-[18px] shrink-0 rounded-full border-[1.5px] border-field group-data-[state=checked]:border-[5px] group-data-[state=checked]:border-brand" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-md font-semibold text-ink">{it.label}</span>
            {it.description && <span className="text-sm text-muted">{it.description}</span>}
            {it.aside && <span className="mt-1 text-md font-semibold text-ink">{it.aside}</span>}
          </span>
        </RG.Item>
      ))}
    </RG.Root>
  );
}

/** Переключатель на общей подложке для фильтров и коротких вариантов (срок оплаты, вкладки типов). */
export function SegmentedControl({ label, items, value, onValueChange }: { label: string; items: { value: string; label: ReactNode }[]; value: string; onValueChange: (v: string) => void }) {
  return (
    <RG.Root aria-label={label} value={value} onValueChange={onValueChange} className="inline-flex w-fit flex-wrap gap-0.5 rounded-lg bg-subtle p-[3px]">
      {items.map((it) => (
        <RG.Item key={it.value} value={it.value}
          className="h-10 rounded-sm px-3 text-base font-medium text-muted transition-colors hover:text-ink data-[state=checked]:bg-surface data-[state=checked]:text-ink data-[state=checked]:shadow-raised">
          {it.label}
        </RG.Item>
      ))}
    </RG.Root>
  );
}

/** Вкладки на общей подложке: разделы страницы услуги. */
export function Tabs({ label, items, defaultValue }: { label: string; items: { value: string; label: ReactNode; content: ReactNode }[]; defaultValue?: string }) {
  return (
    <RTabs.Root defaultValue={defaultValue ?? items[0]?.value} className="flex flex-col gap-4">
      <RTabs.List aria-label={label} className="flex w-fit max-w-full gap-0.5 overflow-x-auto overflow-y-hidden rounded-lg bg-subtle p-[3px]">
        {items.map((it) => (
          <RTabs.Trigger key={it.value} value={it.value}
            className="h-10 whitespace-nowrap rounded-sm px-3 text-base font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-raised">
            {it.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {items.map((it) => <RTabs.Content key={it.value} value={it.value}>{it.content}</RTabs.Content>)}
    </RTabs.Root>
  );
}
