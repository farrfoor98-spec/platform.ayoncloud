import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, cloneElement, isValidElement, type ReactElement } from 'react';
import { cn } from '../lib/cn.js';

const control = 'w-full rounded-md border border-field bg-surface px-3 text-md text-ink placeholder:text-faint focus-visible:border-brand focus-visible:shadow-focus focus-visible:outline-none disabled:bg-subtle disabled:text-muted aria-[invalid=true]:border-bad-ink';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(control, 'h-11', className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(control, 'min-h-20 py-2.5', className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={cn(control, 'h-11 pr-8', className)} {...p}>{children}</select>;
});

export const Checkbox = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode }>(function Checkbox({ className, label, ...p }, ref) {
  return (
    <label className={cn('inline-flex min-h-10 cursor-pointer items-start gap-3 py-2 text-base text-body', className)}>
      <input ref={ref} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" {...p} />
      <span>{label}</span>
    </label>
  );
});

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Действие справа в строке подписи («Забыли пароль?»); в порядке Tab идёт после поля. */
  action?: ReactNode;
  className?: string;
  /** Один элемент управления: Input, Select, Textarea. id и aria-* подставятся сами. */
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}

/** Подпись, подсказка и ошибка, связанные с полем для программ чтения экрана. */
export function Field({ label, hint, error, action, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const control = isValidElement(children)
    ? cloneElement(children, { id, 'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined, 'aria-invalid': error ? true : undefined })
    : children;
  return (
    <div className={cn('relative flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-base font-medium text-body">{label}</label>
      {control}
      {action && <div className="absolute right-0 top-0 text-base">{action}</div>}
      {hint && !error && <p id={hintId} className="text-sm text-muted">{hint}</p>}
      {error && <p id={errId} className="text-sm font-medium text-bad-ink">{error}</p>}
    </div>
  );
}
