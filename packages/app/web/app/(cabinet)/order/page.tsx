'use client';
/** «Новый сервер»: выбор между VPS и выделенным сервером (change add-vps-ordering). */
import Link from 'next/link';
import { Breadcrumbs, PageBody, PageHeader } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../_lib/api';
import { useRestricted } from '../../_lib/account';

export default function NewServerPage() {
  const restricted = useRestricted();
  const cards = [
    { href: '/order/vps', title: at('newVps', LOCALE), text: at('vpsCardText', LOCALE) },
    { href: '/order/dedicated', title: at('newDedicated', LOCALE), text: at('dedicatedCardText', LOCALE) },
  ];
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('overview', LOCALE), href: '/' }, { label: at('newServer', LOCALE) }]} />
      <PageHeader title={at('newServer', LOCALE)} subtitle={at('newServerLead', LOCALE)} />
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((c) => restricted ? (
          <div key={c.href} aria-disabled className="flex min-h-24 cursor-not-allowed flex-col gap-1.5 rounded-lg border border-line bg-surface p-5 opacity-60">
            <span className="text-lg font-semibold text-ink">{c.title}</span>
            <span className="text-base text-muted">{c.text}</span>
          </div>
        ) : (
          <Link key={c.href} href={c.href} className="flex min-h-24 flex-col gap-1.5 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-brand focus-visible:border-brand">
            <span className="text-lg font-semibold text-ink">{c.title}</span>
            <span className="text-base text-muted">{c.text}</span>
          </Link>
        ))}
      </div>
    </PageBody>
  );
}
