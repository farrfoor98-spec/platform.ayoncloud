'use client';
/**
 * «Счета и оплата» (change add-manual-billing, spec billing «Client invoices list»). Макета нет — по образцу таблицы F-AdminPayments.
 * Баланс сверху; есть неоплаченные — предупреждение со ссылкой на самый ранний.
 */
import Link from 'next/link';
import { Breadcrumbs, Callout, EmptyState, Money, PageBody, PageHeader, Panel, Section, StatusPill, Table, Td, Th, Tr, buttonClasses } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../_lib/api';
import { loadInvoices, tjDate, useLoad } from '../../_lib/billing';

export default function InvoicesPage() {
  const { data, error } = useLoad(loadInvoices, []);
  const unpaid = data?.invoices.filter((i) => i.status === 'open') ?? [];
  const earliest = unpaid[unpaid.length - 1];
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('invoicesTitle', LOCALE) }]} />
      <PageHeader title={at('invoicesTitle', LOCALE)} subtitle={at('invoicesLead', LOCALE)} />
      {error && <Callout tone="bad">{error.message}</Callout>}
      {earliest && (
        <Callout tone="warn">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {at('unpaidInvoice', LOCALE, { label: earliest.label })}
            <Link href={`/invoices/${earliest.id}`} className="font-semibold underline">{at('openInvoice', LOCALE)}</Link>
          </span>
        </Callout>
      )}
      {data && (
        <>
          <Section title={at('balanceLabel', LOCALE)} description={at('balanceHint', LOCALE)}>
            <Panel><Money dirams={data.balance} locale={LOCALE} size="lg" /></Panel>
          </Section>
          <Section>
            {data.invoices.length === 0 ? (
              <Panel>
                <EmptyState title={at('invoicesEmpty', LOCALE)} action={<Link href="/order" className={buttonClasses({ size: 'sm' })}>{at('newServer', LOCALE)}</Link>}>
                  {at('invoicesEmptyLead', LOCALE)}
                </EmptyState>
              </Panel>
            ) : (
              <Table minWidth={560}>
                <thead>
                  <Tr>
                    <Th>{at('colInvoice', LOCALE)}</Th>
                    <Th>{at('colDate', LOCALE)}</Th>
                    <Th className="text-right">{at('colSum', LOCALE)}</Th>
                    <Th>{at('colStatus', LOCALE)}</Th>
                    <Th>{at('colDue', LOCALE)}</Th>
                  </Tr>
                </thead>
                <tbody>
                  {data.invoices.map((i) => (
                    <Tr key={i.id}>
                      <Td><Link href={`/invoices/${i.id}`} className="font-semibold text-brand hover:underline">{i.label}</Link></Td>
                      <Td>{tjDate(i.createdAt)}</Td>
                      <Td className="text-right"><Money dirams={i.total} locale={LOCALE} /></Td>
                      <Td><StatusPill kind="invoice" status={i.status} locale={LOCALE} /></Td>
                      <Td>{i.status === 'open' && i.dueAt ? tjDate(i.dueAt) : '—'}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>
        </>
      )}
    </PageBody>
  );
}
