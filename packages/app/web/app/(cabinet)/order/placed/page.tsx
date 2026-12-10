'use client';
/**
 * «Заказ оформлен» (артборд F-Checkout): номер счёта, сумма, «Оплатить до …». Данные — из адреса после оформления;
 * страница счёта и оплата — в add-manual-billing.
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Breadcrumbs, Callout, DataRow, Money, PageBody, PageHeader, Panel, Section, buttonClasses } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../../_lib/api';
import { dueText } from '../../../_lib/order';

function Placed() {
  const sp = useSearchParams();
  const total = Number(sp.get('total'));
  const due = sp.get('due');
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('newServer', LOCALE), href: '/order' }, { label: at('orderPlaced', LOCALE) }]} />
      <PageHeader title={at('orderPlaced', LOCALE)} subtitle={at('orderNumber', LOCALE, { n: sp.get('order') ?? '' })} />
      <Section className="max-w-xl">
        <Panel className="gap-0">
          <DataRow label={at('invoice', LOCALE)}>{sp.get('invoice')}</DataRow>
          {Number.isInteger(total) && <DataRow label={at('invoiceSum', LOCALE)}><Money dirams={total} locale={LOCALE} size="lg" /></DataRow>}
          {due && <div className="pt-3"><Callout tone="warn">{dueText(due)}</Callout></div>}
          <p className="pt-3 text-base text-muted">{at('orderPlacedText', LOCALE)}</p>
          <div className="pt-3"><Link href="/" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('toOverview', LOCALE)}</Link></div>
        </Panel>
      </Section>
    </PageBody>
  );
}

export default function PlacedPage() {
  return <Suspense><Placed /></Suspense>;
}
