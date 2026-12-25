'use client';
import { useSyncExternalStore } from 'react';
import { isDark, setDark, subscribeTheme } from '../lib/theme.js';

/** Строка «Тёмная тема» в сайдбаре над аккаунтом (F-Dashboard). */
export function ThemeSwitch({ label }: { label: string }) {
  const dark = useSyncExternalStore(subscribeTheme, isDark, () => false);
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 px-2.5 text-base text-body">
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" /></svg>
      <span className="min-w-0 flex-1">{label}</span>
      <input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} className="size-4.5 shrink-0 accent-brand" />
    </label>
  );
}
