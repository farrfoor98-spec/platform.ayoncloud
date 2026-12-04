import type { Locale } from '@ayon/types';
import { formatMoney } from '../lib/money.js';
import { cn } from '../lib/cn.js';

/** Сумма в сомони из целых дирамов. Никогда не форматируйте деньги в экранах вручную. */
export function Money({ dirams, locale = 'ru', className, size = 'inherit' }: { dirams: number; locale?: Locale; className?: string; size?: 'inherit' | 'lg' | 'xl' }) {
  return (
    <span className={cn('whitespace-nowrap tabular-nums', size === 'lg' && 'text-xl font-semibold', size === 'xl' && 'text-3xl font-semibold tracking-tight', className)}>
      {formatMoney(dirams, locale)}
    </span>
  );
}
