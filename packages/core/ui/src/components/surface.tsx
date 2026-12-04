import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

/** Секция: серая подложка, заголовок и белое содержимое (Panel) внутри. */
export function Section({ title, description, actions, children, className }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('flex flex-col rounded-xl border border-line bg-subtle p-1.5', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-end gap-3 px-3.5 pb-3.5 pt-3">
          <div className="flex min-w-60 flex-1 flex-col gap-1">
            {title && <h2 className="text-lg font-semibold text-ink">{title}</h2>}
            {description && <p className="text-base text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Panel({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-3.5 rounded-lg border border-line bg-surface p-4.5', className)} {...p} />;
}

/** Строка «название — значение» для блоков сведений. */
export function DataRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-2.5 text-base last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium text-ink">{children}</span>
    </div>
  );
}

export function Meter({ label, value, max = 100, tone = 'sky', children }: { label: string; value: number; max?: number; tone?: 'sky' | 'apricot'; children?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-muted">{label}</span>
      {children}
      <span role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className="h-1.5 overflow-hidden rounded-full bg-line">
        <span className={cn('block h-full rounded-full', tone === 'sky' ? 'bg-sky' : 'bg-apricot')} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

const calloutTone = { info: 'bg-work-soft text-work-ink', warn: 'bg-warn-soft text-warn-ink', bad: 'bg-bad-soft text-bad-ink', ok: 'bg-ok-soft text-ok-ink' } as const;
export function Callout({ tone = 'info', title, children }: { tone?: keyof typeof calloutTone; title?: ReactNode; children: ReactNode }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'note'} className={cn('flex flex-col gap-1 rounded-lg px-4 py-3 text-base leading-relaxed', calloutTone[tone])}>
      {title && <strong className="font-semibold">{title}</strong>}
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="text-lg font-semibold text-ink">{title}</p>
      {children && <p className="max-w-md text-base text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
