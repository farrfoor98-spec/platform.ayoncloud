import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

/** Таблица в своей рамке: на узком экране прокручивается только она. */
export function Table({ className, minWidth = 640, ...p }: HTMLAttributes<HTMLTableElement> & { minWidth?: number }) {
  return (
    <div data-slot="table" className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className={cn('w-full border-collapse text-base', className)} style={{ minWidth }} {...p} />
    </div>
  );
}
export function Th({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn('h-10 border-b border-line px-4 first:pl-5 last:pr-5 text-left text-base font-medium text-ink', className)} {...p} />;
}
export function Td({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-b border-line px-4 py-3 first:pl-5 last:pr-5 align-middle text-ink [tr:last-child_&]:border-b-0', className)} {...p} />;
}
export function Tr({ selected, className, ...p }: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return <tr aria-selected={selected || undefined} className={cn('transition-colors [tbody_&]:hover:bg-subtle/50', selected && 'bg-brand-soft shadow-[inset_3px_0_0_var(--color-brand)]', className)} {...p} />;
}
