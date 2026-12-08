'use client';
/** Двухпанельный каркас входа и регистрации по артбордам F-Login / F-Register: форма слева, карта регионов справа (скрыта, если API недоступен). */
import type { ReactNode } from 'react';
import { LocaleProvider, Panel, RegionMap } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from './api';
import { useMapRegions } from './regions-context';

export function AuthFrame({ title, aside, children, sideTitle }: { title: ReactNode; aside?: ReactNode; sideTitle?: ReactNode; children: ReactNode }) {
  const regions = useMapRegions();
  return (
    <LocaleProvider locale={LOCALE}>
      <main className="grid min-h-dvh bg-page lg:grid-cols-2">
        <section className="flex flex-col px-6 py-8 sm:px-12">
          <span className="text-lg font-semibold text-brand">{at('brand', LOCALE)}</span>
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-10">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-ink">{title}</h1>
              {aside && <p className="text-base text-muted">{aside}</p>}
            </div>
            {children}
          </div>
        </section>
        <aside className="hidden flex-col justify-center gap-6 bg-navy px-12 py-10 lg:flex">
          <h2 className="text-xl font-semibold text-white">{sideTitle ?? at('welcomeBack', LOCALE)}</h2>
          {regions && <Panel className="p-4"><RegionMap regions={regions} locale={LOCALE} width={420} /></Panel>}
          <p className="max-w-md text-base text-white/80">{at('sideNote', LOCALE)}</p>
        </aside>
      </main>
    </LocaleProvider>
  );
}
