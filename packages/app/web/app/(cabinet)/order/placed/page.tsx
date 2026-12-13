'use client';
/**
 * «Заказ оформлен» (артборд F-Checkout): номер счёта, сумма, «Оплатить до …» и ссылка на страницу счёта с реквизитами.
 * Данные — из адреса после оформления; paid=1 — счёт сразу оплачен с баланса (add-manual-billing).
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
  const invoiceId = sp.get('invoiceId');
  const paid = sp.get('paid') === '1';
  // from=domains — заказ доменов (add-domain-ordering): хлебные крошки ведут к «Доменам».
  const domains = sp.get('from') === 'domains';
  const back = domains ? { label: at('domainsTitle', LOCALE), href: '/domains' } : { label: at('newServer', LOCALE), href: '/order' };
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[back, { label: at('orderPlaced', LOCALE) }]} />
      <PageHeader title={at('orderPlaced', LOCALE)} subtitle={at('orderNumber', LOCALE, { n: sp.get('order') ?? '' })} />
      <Section className="max-w-xl">
        <Panel className="gap-0">
          <DataRow label={at('invoice', LOCALE)}>{sp.get('invoice')}</DataRow>
          {Number.isInteger(total) && <DataRow label={at('invoiceSum', LOCALE)}><Money dirams={total} locale={LOCALE} size="lg" /></DataRow>}
          {paid
            ? <div className="pt-3"><Callout tone="ok" title={at('paidFromBalance', LOCALE)}>{at('paidFromBalanceText', LOCALE)}</Callout></div>
            : due && <div className="pt-3"><Callout tone="warn">{dueText(due)}</Callout></div>}
          {!paid && <p className="pt-3 text-base text-muted">{at(domains ? 'domainOrderPlacedText' : 'orderPlacedText', LOCALE)}</p>}
          <div className="flex flex-wrap gap-2 pt-3">
            {invoiceId && <Link href={`/invoices/${invoiceId}`} className={buttonClasses({ size: 'sm' })}>{at('openInvoice', LOCALE)}</Link>}
            <Link href="/" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('toOverview', LOCALE)}</Link>
          </div>
        </Panel>
      </Section>
    </PageBody>
  );
}

export default function PlacedPage() {
  return <Suspense><Placed /></Suspense>;
}
