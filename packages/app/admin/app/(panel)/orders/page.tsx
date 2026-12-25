'use client';
/**
 * «Заказы» (change add-manual-billing, spec billing «Admin orders list»; макета нет — по образцу F-AdminPayments).
 * Все заказы, новые сверху; фильтр по статусу, поиск по номеру заказа или счёта и по клиенту. Видят все сотрудники.
 */
import { useState, type FormEvent } from 'react';
import { Button, Callout, EmptyState, Input, Money, PageBody, PageHeader, Panel, Section, SegmentedControl, StatusPill, Table, Td, Th, Tr } from '@ayon/ui';
import { at, orderStatusLabel } from '@ayon/dictionary';
import type { OrderStatus } from '@ayon/types';
import { LOCALE, ayon } from '../../_lib/api';
import { tjDate, usePagedList } from '../../_lib/billing';

const load = (f: { q: string; status: string }, offset: number) =>
  ayon('GET /v1/admin/orders', { query: { q: f.q, offset, ...(f.status === 'all' ? {} : { status: f.status as OrderStatus }) } });

const FILTERS: (OrderStatus | 'all')[] = ['all', 'awaiting_payment', 'provisioning', 'completed', 'cancelled'];

export default function OrdersPage() {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const list = usePagedList(load, { q, status });

  function search(e: FormEvent) {
    e.preventDefault();
    setQ(input.trim());
  }

  return (
    <PageBody>
      <PageHeader title={at('ordersTitle', LOCALE)} subtitle={at('ordersLead', LOCALE)} />
      <Section>
      <div className="flex flex-wrap items-center gap-3 px-2 pb-3 pt-2">
        <form onSubmit={search} className="flex min-w-0 max-w-xl flex-1 gap-3" role="search">
          <Input aria-label={at('searchOrders', LOCALE)} placeholder={at('searchOrders', LOCALE)} value={input} onChange={(e) => setInput(e.target.value)} />
          <Button type="submit" size="lg" loading={list.busy}>{at('search', LOCALE)}</Button>
        </form>
        <SegmentedControl label={at('colStatus', LOCALE)} value={status} onValueChange={setStatus}
          items={FILTERS.map((s) => ({ value: s, label: s === 'all' ? at('allStatuses', LOCALE) : orderStatusLabel[s][LOCALE] }))} />
      </div>
      {list.error && <Callout tone="bad">{list.error}</Callout>}
      {list.items && list.items.length === 0 && <Panel><EmptyState title={at(q || status !== 'all' ? 'ordersNotFound' : 'ordersEmpty', LOCALE)} /></Panel>}
      {list.items && list.items.length > 0 && (
        <Table minWidth={980}>
          <thead>
            <Tr>
              <Th>{at('colOrder', LOCALE)}</Th>
              <Th>{at('colClient', LOCALE)}</Th>
              <Th>{at('colItems', LOCALE)}</Th>
              <Th className="text-right">{at('colSum', LOCALE)}</Th>
              <Th>{at('colStatus', LOCALE)}</Th>
              <Th>{at('colInvoice', LOCALE)}</Th>
              <Th>{at('colDue', LOCALE)}</Th>
            </Tr>
          </thead>
          <tbody>
            {list.items.map((o) => (
              <Tr key={o.id}>
                <Td className="font-semibold">{at('orderNo', LOCALE, { n: String(o.number) })}<span className="block text-sm font-normal text-muted">{tjDate(o.createdAt)}</span></Td>
                <Td>{o.account.name}</Td>
                <Td>{o.lines.map((l, i) => <div key={i}>{l.planName}{l.hostname ? ` · ${l.hostname}` : ''}</div>)}</Td>
                <Td className="text-right"><Money dirams={o.total} locale={LOCALE} /></Td>
                <Td><StatusPill kind="order" status={o.status} locale={LOCALE} /></Td>
                <Td>{o.invoice ? <span className="flex flex-col items-start gap-1">{o.invoice.label}<StatusPill kind="invoice" status={o.invoice.status} locale={LOCALE} /></span> : '—'}</Td>
                <Td>{o.invoice?.status === 'open' && o.invoice.dueAt ? tjDate(o.invoice.dueAt) : '—'}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      </Section>
      {list.hasMore && <div><Button variant="secondary" loading={list.busy} onClick={() => void list.more()}>{at('showMore', LOCALE)}</Button></div>}
    </PageBody>
  );
}
