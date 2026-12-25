'use client';
/**
 * «Домены» по артборду F-Domains (change add-domain-ordering, spec domains): поиск по зонам .tj и .com.tj, выбор нескольких имён,
 * оформление одним заказом и «Мои домены» с автопродлением и продлением. Цены считает сервер; экран только показывает их.
 */
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Badge, Breadcrumbs, Button, Callout, Checkbox, EmptyState, Field, Input, Money, PageBody, PageHeader, Panel, Section, Switch, Table, Td, Th, Tr, buttonClasses, type Tone,
} from '@ayon/ui';
import { at, domainAvailabilityLabel } from '@ayon/dictionary';
import type { DomainAvailability } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { tjDate, useLoad } from '../../_lib/billing';
import { useRestricted } from '../../_lib/account';
import { SUPPORT_TELEGRAM_URL } from '../../_lib/services';
import { DomainStatusBadge, loadDomains, registrantHint, searchDomains, type DomainItem, type SearchResult } from '../../_lib/domains';

const availabilityTone: Record<DomainAvailability, Tone> = { free: 'ok', taken: 'mute', unknown: 'warn' };

export default function DomainsPage() {
  const router = useRouter();
  const restricted = useRestricted();
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<{ field?: string; limited?: boolean; message?: string }>({});
  const [selected, setSelected] = useState<Map<string, number>>(new Map());
  const [terms, setTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<{ message: string; registrant?: boolean } | null>(null);

  async function search(e: FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setSearching(true); setSearchError({}); setResults(null);
    try {
      setResults((await searchDomains(q)).results);
    } catch (err) {
      const f = formError(err);
      if (f.code === 'domain_search_limited') setSearchError({ limited: true, message: f.message });
      else if (f.fields.q) setSearchError({ field: f.fields.q });
      else setSearchError({ message: f.message });
    } finally { setSearching(false); }
  }

  function toggle(r: SearchResult) {
    const next = new Map(selected);
    if (next.has(r.fqdn)) next.delete(r.fqdn); else next.set(r.fqdn, r.price ?? 0);
    setSelected(next);
    setCheckoutError(null);
  }

  const total = [...selected.values()].reduce((s, p) => s + p, 0);

  async function checkout() {
    if (!terms) return setTermsError(true);
    setBusy(true); setCheckoutError(null);
    try {
      const r = await ayon('POST /v1/orders/domains', { body: { names: [...selected.keys()], expectedTotal: total, acceptTerms: true } });
      const p = new URLSearchParams({ order: String(r.number), invoice: r.invoice.label, invoiceId: r.invoice.id, total: String(r.invoice.total), due: r.invoice.dueAt, from: 'domains' });
      if (r.invoice.paidFromBalance) p.set('paid', '1');
      router.push(`/order/placed?${p.toString()}`);
    } catch (err) {
      setBusy(false);
      const hint = registrantHint(err);
      setCheckoutError(hint ? { message: hint, registrant: true } : { message: formError(err).message });
    }
  }

  const footer = selected.size > 0 && (
    <div className="sticky bottom-0 z-10 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:px-8">
      <div className="mx-auto flex w-full max-w-content flex-col gap-3">
        {checkoutError && (
          <Callout tone={checkoutError.registrant ? 'warn' : 'bad'}>
            {checkoutError.message}
            {checkoutError.registrant && <> <Link href="/profile" className="font-semibold underline">{at('domainGoProfile', LOCALE)}</Link></>}
          </Callout>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex min-w-48 flex-1 flex-col">
            <span className="font-semibold text-ink">{at('domainsSelectedCount', LOCALE, { n: String(selected.size) })}</span>
            <span className="text-sm text-muted">{at('domainOneYear', LOCALE)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <Checkbox label={at('acceptOffer', LOCALE)} checked={terms} onChange={(e) => { setTerms(e.target.checked); setTermsError(false); }} />
            {termsError && <p role="alert" className="text-sm font-medium text-bad-ink">{at('acceptOfferRequired', LOCALE)}</p>}
          </div>
          <Money dirams={total} locale={LOCALE} size="lg" />
          <Button onClick={checkout} loading={busy} disabled={restricted}>{at('domainCheckout', LOCALE)}</Button>
        </div>
      </div>
    </div>
  );

  return (
    <PageBody footer={footer}>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('domainsTitle', LOCALE) }]} />
      <PageHeader title={at('domainsTitle', LOCALE)} subtitle={at('domainsLead', LOCALE)} />

      <Section>
        <Panel>
          <form onSubmit={search} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
            <div className="flex-1">
              <Field label={at('domainSearchLabel', LOCALE)} error={searchError.field}>
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={at('domainSearchPlaceholder', LOCALE)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              </Field>
            </div>
            <Button type="submit" size="lg" loading={searching} className="sm:mt-7">{at('domainSearchButton', LOCALE)}</Button>
          </form>
          {searchError.limited && <Callout tone="warn">{searchError.message}</Callout>}
          {searchError.message && !searchError.limited && <Callout tone="bad">{searchError.message}</Callout>}
          {searching && <SearchSkeleton />}
          {results && <SearchResults results={results} selected={selected} onToggle={toggle} />}
        </Panel>
      </Section>

      <MyDomains />
    </PageBody>
  );
}

/** Строки-скелеты на время проверки: по одной на зону. */
function SearchSkeleton() {
  return (
    <ul aria-busy="true" className="flex flex-col divide-y divide-line">
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center gap-4 py-3">
          <span className="h-5 w-48 animate-pulse rounded bg-subtle" />
          <span className="h-5 w-20 animate-pulse rounded-full bg-subtle" />
          <span className="ml-auto h-9 w-24 animate-pulse rounded-md bg-subtle" />
        </li>
      ))}
    </ul>
  );
}

function SearchResults({ results, selected, onToggle }: { results: SearchResult[]; selected: Map<string, number>; onToggle: (r: SearchResult) => void }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {results.map((r) => {
        const isSelected = selected.has(r.fqdn);
        return (
          <li key={r.fqdn} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <span className="min-w-0 flex-1 break-words text-lg font-semibold text-ink">{r.fqdn}</span>
            <Badge tone={availabilityTone[r.availability]}>{domainAvailabilityLabel[r.availability][LOCALE]}</Badge>
            {r.price !== null && (
              <PricePerYear dirams={r.price} />
            )}
            {r.availability !== 'taken' && (
              <Button size="sm" variant={isSelected ? 'secondary' : 'primary'} onClick={() => onToggle(r)} aria-pressed={isSelected}>
                {at(isSelected ? 'domainUnselect' : 'domainSelect', LOCALE)}
              </Button>
            )}
            {r.availability === 'unknown' && <p className="w-full text-sm text-muted">{at('domainManualHint', LOCALE)}</p>}
          </li>
        );
      })}
    </ul>
  );
}

/** «150 сомони/год»: сумма — через Money, подпись — из шаблона словаря «{price}/год». */
function PricePerYear({ dirams }: { dirams: number }) {
  const [before, after] = at('domainPricePerYear', LOCALE, { price: '\u0000' }).split('\u0000');
  return <span className="text-base text-body">{before}<Money dirams={dirams} locale={LOCALE} />{after}</span>;
}

/** «Мои домены»: статус, дата окончания, DNS, автопродление, «Продлить» → страница счёта. */
function MyDomains() {
  const router = useRouter();
  const [reload, setReload] = useState(0);
  const { data, error } = useLoad(loadDomains, [reload]);
  const [rowError, setRowError] = useState<string | null>(null);
  const [renewing, setRenewing] = useState<string | null>(null);

  async function setAutoRenew(d: DomainItem, on: boolean) {
    setRowError(null);
    try {
      await ayon('PATCH /v1/domains/:id', { params: { id: d.id }, body: { autoRenew: on } });
      setReload((n) => n + 1);
    } catch (e) { setRowError(formError(e).message); }
  }
  async function renew(d: DomainItem) {
    setRowError(null); setRenewing(d.id);
    try {
      const r = await ayon('POST /v1/domains/:id/renew', { params: { id: d.id } });
      router.push(`/invoices/${r.invoiceId}`);
    } catch (e) { setRowError(formError(e).message); setRenewing(null); }
  }

  const transfer = SUPPORT_TELEGRAM_URL && (
    <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noreferrer" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('domainTransfer', LOCALE)}</a>
  );
  const visible = data?.filter((d) => d.status !== 'deleted');
  return (
    <Section title={at('myDomainsTitle', LOCALE)} actions={transfer || undefined}>
      {error && <Panel><Callout tone="bad">{at('myDomainsError', LOCALE)}</Callout></Panel>}
      {rowError && <Panel><Callout tone="bad">{rowError}</Callout></Panel>}
      {!data && !error && <Panel><div aria-busy="true" className="h-24 animate-pulse rounded bg-subtle" /></Panel>}
      {visible && visible.length === 0 && <Panel><EmptyState title={at('myDomainsEmpty', LOCALE)} /></Panel>}
      {visible && visible.length > 0 && (
        <Table minWidth={760}>
          <thead>
            <Tr>
              <Th>{at('colDomain', LOCALE)}</Th>
              <Th>{at('colDomainStatus', LOCALE)}</Th>
              <Th>{at('colExpires', LOCALE)}</Th>
              <Th>{at('colDns', LOCALE)}</Th>
              <Th>{at('colAutoRenew', LOCALE)}</Th>
              {/* relative: подпись sr-only не выходит за контейнер прокрутки таблицы на узком экране */}
              <Th className="relative"><span className="sr-only">{at('domainRenew', LOCALE)}</span></Th>
            </Tr>
          </thead>
          <tbody>
            {visible.map((d) => {
              const renewable = d.status === 'active' || d.status === 'expiring' || d.status === 'expired';
              return (
                <Tr key={d.id}>
                  <Td><Link href={`/domains/${d.id}`} className="font-semibold text-brand hover:underline">{d.fqdn}</Link></Td>
                  <Td><DomainStatusBadge status={d.status} /></Td>
                  <Td>{d.expiresAt ? tjDate(d.expiresAt) : '—'}</Td>
                  <Td>{renewable ? at(d.usesAyonDns ? 'dnsAyon' : 'dnsCustom', LOCALE) : '—'}</Td>
                  <Td className="relative">
                    {renewable
                      ? <span className="inline-flex"><Switch label={<span className="sr-only">{at('colAutoRenew', LOCALE)} {d.fqdn}</span>} checked={d.autoRenew} onCheckedChange={(on) => void setAutoRenew(d, on)} /></span>
                      : '—'}
                  </Td>
                  <Td>
                    {renewable && (
                      d.openRenewalInvoiceId
                        ? <Link href={`/invoices/${d.openRenewalInvoiceId}`} className={buttonClasses({ size: 'sm', variant: 'secondary' })}>{at('domainRenew', LOCALE)}</Link>
                        : <Button size="sm" variant="secondary" loading={renewing === d.id} onClick={() => void renew(d)}>{at('domainRenew', LOCALE)}</Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Section>
  );
}
