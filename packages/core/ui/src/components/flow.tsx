'use client';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
import { t } from '../lib/strings.js';
import { Button } from './button.js';

/** Нижняя панель мастера: «Назад», шаг N из M, главное действие. */
export function WizardFooter({ step, total, onBack, onNext, nextLabel, nextDisabled, aside }: {
  step: number; total: number; onBack?: () => void; onNext: () => void; nextLabel?: ReactNode; nextDisabled?: boolean; aside?: ReactNode;
}) {
  const locale = useLocale();
  return (
    <footer className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-3 md:px-8">
      {step > 1 && onBack ? <Button variant="secondary" size="sm" onClick={onBack}>{t('back', locale)}</Button> : <span className="w-0" />}
      <div className="flex flex-1 items-center justify-center gap-2.5 text-sm text-muted">
        <span aria-hidden className="flex gap-1">
          {Array.from({ length: total }, (_, i) => <span key={i} className={cn('h-1 w-5 rounded-full', i < step ? 'bg-brand' : 'bg-line')} />)}
        </span>
        <span aria-live="polite">{t('stepOf', locale, { n: step, m: total })}</span>
      </div>
      {aside}
      <Button size="sm" onClick={onNext} disabled={nextDisabled}>{nextLabel ?? t('next', locale)}</Button>
    </footer>
  );
}

/** Ход заказа: заказ → оплата → установка → доступ. current — индекс текущего шага, progress 0..1 внутри него. */
export function OrderProgress({ steps, current, progress = 0.5 }: { steps: ReactNode[]; current: number; progress?: number }) {
  return (
    <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((s, i) => {
        const done = i < current; const now = i === current;
        return (
          <li key={i} aria-current={now ? 'step' : undefined} className={cn('flex flex-col gap-1.5 text-xs', now ? 'font-semibold text-ink' : 'text-muted')}>
            <span className="h-1 overflow-hidden rounded-full bg-line">
              <span className={cn('block h-full', done ? 'bg-brand' : 'bg-sky')} style={{ width: done ? '100%' : now ? `${Math.round(progress * 100)}%` : '0%' }} />
            </span>
            {s}
          </li>
        );
      })}
    </ol>
  );
}
