import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn.js';

export const buttonClasses = cva(
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-brand-fill font-semibold text-white hover:bg-brand-fill-hover',
        secondary: 'border border-line-strong bg-surface text-body hover:bg-subtle',
        ghost: 'text-body hover:bg-subtle',
        danger: 'bg-bad-fill text-white hover:bg-bad-fill/90',
      },
      size: {
        sm: 'h-10 px-3 text-base',
        md: 'h-10 px-4 text-base',
        lg: 'h-11 px-5 text-base',
        icon: 'size-10',
      },
      full: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonClasses> {
  loading?: boolean;
}

/** Кнопка. Для ссылки-кнопки: <Link className={buttonClasses({ variant: 'secondary' })}>. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, full, loading, disabled, children, type = 'button', ...props }, ref,
) {
  return (
    <button ref={ref} type={type} className={cn(buttonClasses({ variant, size, full }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  );
});
