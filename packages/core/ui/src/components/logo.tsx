import type { ReactNode } from 'react';

/** Логотип AYON cloud. src даёт приложение (импорт картинки): tsc не копирует файлы в dist. badge — метка рядом («Админ»). В тёмной теме чёрное слово становится белым, облако остаётся голубым. */
export function Logo({ src, label, size = 'sm', badge }: { src: string; label: string; size?: 'sm' | 'lg'; badge?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <img src={src} alt={label} width={655} height={96} className={size === 'lg' ? 'h-7 w-auto dark:invert dark:hue-rotate-180' : 'h-5 w-auto dark:invert dark:hue-rotate-180'} />
      {badge && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">{badge}</span>}
    </span>
  );
}
