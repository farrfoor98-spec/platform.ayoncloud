'use client';
/** Двухпанельный каркас входа и регистрации по артбордам F-Login / F-Register: форма слева, карта регионов справа (скрыта, если API недоступен). */
import type { ReactNode } from 'react';
import { LocaleProvider, Logo, RegionMap } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import logo from '../_assets/ayon-cloud.png';
import { LOCALE } from './api';
import { useMapRegions } from './regions-context';

export function AuthFrame({ title, aside, children, sideTitle }: { title: ReactNode; aside?: ReactNode; sideTitle?: ReactNode; children: ReactNode }) {
  const regions = useMapRegions();
  return (
    <LocaleProvider locale={LOCALE}>
      <main className="grid min-h-dvh bg-surface lg:grid-cols-2">
        <section className="flex flex-col px-6 py-8 sm:px-12">
          <span className="flex min-h-11 items-center"><Logo src={logo.src} label={at('brand', LOCALE)} size="lg" /></span>
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-10">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-title font-semibold tracking-tight text-ink">{title}</h1>
              {aside && <p className="text-base text-muted">{aside}</p>}
            </div>
            {children}
          </div>
        </section>
        <aside className="hidden flex-col items-center justify-center gap-7 border-l border-line bg-subtle p-10 lg:flex">
          {regions && <RegionMap regions={regions} locale={LOCALE} width={480} />}
          <div className="flex max-w-md flex-col gap-2.5 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-ink">{sideTitle ?? at('welcomeBack', LOCALE)}</h2>
            <p className="text-md text-body">{at('sideNote', LOCALE)}</p>
          </div>
        </aside>
      </main>
    </LocaleProvider>
  );
}
