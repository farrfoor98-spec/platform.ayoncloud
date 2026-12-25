'use client';
/**
 * «Клиенты» (F-AdminClients; change add-admin-clients, spec admin-clients → Client search, Client list columns):
 * аккаунты по телефону, почте, ИНН или части имени; услуги, оплачено за год, баланс, метки «Долг» и «Ограничен».
 * Пустой запрос — последние аккаунты. Действия над пользователями — в карточке, вкладка «Участники».
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Badge, Button, Callout, EmptyState, Input, Money, PageBody, PageHeader, Panel, Section, Table, Td, Th, Tr, formatMoney } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';

const search = (q: string) => ayon('GET /v1/admin/accounts', { query: { q } });
type Row = Awaited<ReturnType<typeof search>>[number];

export default function ClientsPage() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (query: string) => {
    setBusy(true); setError('');
    try { setRows(await search(query.trim())); } catch (err) { setError(formError(err).message || at('clientsError', LOCALE)); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void run(''); }, [run]);

  return (
    <PageBody>
      <PageHeader title={at('clientsTitle', LOCALE)} subtitle={at('clientsLead', LOCALE)} />
      <Section>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void run(q); }} className="flex max-w-xl gap-2 px-2 pb-3 pt-2" role="search">
        <Input aria-label={at('searchClients', LOCALE)} placeholder={at('searchClients', LOCALE)} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" size="lg" loading={busy}>{at('search', LOCALE)}</Button>
      </form>
      {error && <Callout tone="bad">{error}</Callout>}
      {!rows && !error && <Panel><div className="flex flex-col gap-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-md bg-subtle" />)}</div></Panel>}
      {rows && rows.length === 0 && <Panel><EmptyState title={at('clientsEmpty', LOCALE)} /></Panel>}
      {rows && rows.length > 0 && (
        <Table minWidth={880}>
          <thead>
            <Tr>
              <Th>{at('colClientName', LOCALE)}</Th>
              <Th>{at('colClientKind', LOCALE)}</Th>
              <Th className="text-right">{at('colClientServices', LOCALE)}</Th>
              <Th className="text-right">{at('colPaidYear', LOCALE)}</Th>
              <Th className="text-right">{at('colBalance', LOCALE)}</Th>
            </Tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td className="max-w-80">
                  <div className="flex flex-col gap-1">
                    <Link href={`/clients/${r.id}`} className="break-words font-semibold text-brand hover:underline">{r.name}</Link>
                    <div className="flex flex-wrap gap-2">
                      {r.taxId && <span className="text-sm text-muted">{at('taxId', LOCALE)} {r.taxId}</span>}
                      {r.debt > 0 && <Badge tone="bad">{at('clientDebt', LOCALE, { amount: formatMoney(r.debt, LOCALE) })}</Badge>}
                      {r.restricted && <Badge tone="bad">{at('clientRestricted', LOCALE)}</Badge>}
                    </div>
                  </div>
                </Td>
                <Td>{at(r.kind === 'company' ? 'company' : 'privatePerson', LOCALE)}</Td>
                <Td className="text-right tabular-nums">{r.services}</Td>
                <Td className="text-right"><Money dirams={r.paidYear} locale={LOCALE} /></Td>
                <Td className="text-right"><Money dirams={r.balance} locale={LOCALE} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      </Section>
    </PageBody>
  );
}
