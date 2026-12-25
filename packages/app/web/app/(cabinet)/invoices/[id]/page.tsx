'use client';
/**
 * Страница счёта (change add-manual-billing, spec billing «Transfer details on the invoice»; блок оплаты F-Checkout).
 * Неоплаченный — сумма, «К оплате» с учётом баланса, реквизиты, назначение, PDF; оплаченный — реквизиты скрыты.
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Breadcrumbs, Callout, CodeLine, DataRow, EmptyState, Money, PageBody, PageHeader, Panel, Section, StatusPill, buttonClasses } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../../_lib/api';
import { invoicePdfUrl, loadInvoice, tjDate, useLoad } from '../../../_lib/billing';

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { data: inv, error } = useLoad(() => loadInvoice(id), [id]);
  const crumbs = [{ label: at('invoicesTitle', LOCALE), href: '/invoices' }, { label: inv?.label ?? '…' }];
  if (error) {
    return (
      <PageBody>
        <Breadcrumbs locale={LOCALE} items={crumbs} />
        {error.status === 404
          ? <Panel><EmptyState title={error.message} action={<Link href="/invoices" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('invoicesTitle', LOCALE)}</Link>} /></Panel>
          : <Callout tone="bad">{error.message}</Callout>}
      </PageBody>
    );
  }
  if (!inv) return null;
  const open = inv.status === 'open';
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={crumbs} />
      <PageHeader
        title={at('invoiceTitle', LOCALE, { label: inv.label })}
        subtitle={at('invoiceFrom', LOCALE, { date: tjDate(inv.createdAt) })}
        actions={<a href={invoicePdfUrl(inv.id)} download className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('downloadPdf', LOCALE)}</a>}
      />
      {open && inv.overdue && inv.dueAt && <Callout tone="warn">{at('overdueText', LOCALE, { date: tjDate(inv.dueAt) })}</Callout>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="grid grid-cols-1 content-start gap-4">
          <Section>
            <Panel className="gap-0">
              <DataRow label={at('colStatus', LOCALE)}>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  <StatusPill kind="invoice" status={inv.status} locale={LOCALE} />
                  {!open && inv.paidAt && <span className="text-sm text-muted">{at('invoicePaidAt', LOCALE, { date: tjDate(inv.paidAt) })}</span>}
                </span>
              </DataRow>
              <DataRow label={at('invoiceSum', LOCALE)}><Money dirams={inv.total} locale={LOCALE} /></DataRow>
              {open && inv.balance > 0 && <DataRow label={at('onBalance', LOCALE)}><Money dirams={inv.balance} locale={LOCALE} /></DataRow>}
              {open && <DataRow label={at('amountDue', LOCALE)}><Money dirams={inv.amountDue} locale={LOCALE} size="lg" /></DataRow>}
              {open && inv.dueAt && <DataRow label={at('colDue', LOCALE)}>{tjDate(inv.dueAt)}</DataRow>}
            </Panel>
          </Section>
          {!open && inv.order && <Callout tone="ok">{at('invoicePaidText', LOCALE, { n: String(inv.order.number) })}</Callout>}
          {open && (
            <Section title={at('payeeTitle', LOCALE)}>
              <Panel className="gap-0">
                {inv.payee.sample && <div className="pb-3"><Callout tone="bad">{at('sampleDetails', LOCALE)}</Callout></div>}
                <DataRow label={at('payeeName', LOCALE)}>{inv.payee.name}</DataRow>
                <DataRow label={at('payeeTaxId', LOCALE)}>{inv.payee.taxId}</DataRow>
                <DataRow label={at('payeeBank', LOCALE)}>{inv.payee.bank}</DataRow>
                <DataRow label={at('payeeBic', LOCALE)}>{inv.payee.bankBic}</DataRow>
                <DataRow label={at('payeeAccount', LOCALE)}><span className="break-all">{inv.payee.account}</span></DataRow>
                <div className="grid grid-cols-1 gap-2 pt-3">
                  <span className="text-sm text-muted">{at('purposeTitle', LOCALE)}</span>
                  <CodeLine code={inv.purpose} />
                </div>
                <p className="pt-3 text-base">
                  <span className="font-semibold">{at('confirmNote', LOCALE)}</span>
                  <span className="block text-muted">{at('confirmNoteLead', LOCALE)}</span>
                </p>
              </Panel>
            </Section>
          )}
        </div>
        <Section title={at('invoiceLines', LOCALE)}>
          <Panel className="gap-0">
            {inv.lines.map((l, i) => (
              <DataRow key={i} label={<span>{l.name}{l.hostname ? ` · ${l.hostname}` : ''}<span className="block text-sm text-muted">{at('monthsShort', LOCALE, { n: String(l.periodMonths) })}</span></span>}>
                <Money dirams={l.price} locale={LOCALE} />
              </DataRow>
            ))}
          </Panel>
        </Section>
      </div>
    </PageBody>
  );
}
