'use client';
/**
 * Домен (артборд F-DNS; change add-domain-ordering, spec domains → DNS records, Custom nameservers).
 * «DNS-записи» — таблица и диалог записи с ошибками у полей; «Серверы имён» — DNS AYON или 2–4 своих.
 * Свои серверы имён скрывают таблицу; пока домен регистрируется, записей нет.
 */
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Breadcrumbs, Button, Callout, DataRow, Dialog, EmptyState, Field, Input, PageBody, PageHeader, Panel, RadioCardGroup, Section, Select, Table, Td, Th, Tr, buttonClasses,
} from '@ayon/ui';
import { at, authError, dnsTtlLabel } from '@ayon/dictionary';
import { DNS_TTLS, DnsRecordType } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../../_lib/api';
import { tjDate, useLoad } from '../../../_lib/billing';
import { DomainStatusBadge, loadDomain, loadRecords, recordError, type DnsRecord, type DomainItem } from '../../../_lib/domains';

export default function DomainPage() {
  const { id } = useParams<{ id: string }>();
  const [version, setVersion] = useState(0);
  const { data: d, error } = useLoad(() => loadDomain(id), [id, version]);
  const crumbs = [{ label: at('domainsTitle', LOCALE), href: '/domains' }, { label: d?.fqdn ?? '…' }];
  if (error) {
    return (
      <PageBody>
        <Breadcrumbs locale={LOCALE} items={crumbs} />
        {error.status === 404
          ? <Panel><EmptyState title={authError('not_found', LOCALE)} action={<Link href="/domains" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('domainsTitle', LOCALE)}</Link>} /></Panel>
          : <Callout tone="bad">{error.message}</Callout>}
      </PageBody>
    );
  }
  if (!d) return null;
  const registered = d.status === 'active' || d.status === 'expiring' || d.status === 'expired';
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={crumbs} />
      <PageHeader title={<span className="break-all">{d.fqdn}</span>} subtitle={<DomainStatusBadge status={d.status} />} />
      <Section className="max-w-xl">
        <Panel className="gap-0">
          <DataRow label={at('colExpires', LOCALE)}>{d.expiresAt ? tjDate(d.expiresAt) : '—'}</DataRow>
          <DataRow label={at('colDns', LOCALE)}>{at(d.usesAyonDns ? 'dnsAyon' : 'dnsCustom', LOCALE)}</DataRow>
          <DataRow label={at('colAutoRenew', LOCALE)}>{at(d.autoRenew ? 'autoRenewOn' : 'autoRenewOff', LOCALE)}</DataRow>
        </Panel>
      </Section>
      {!registered
        ? <Callout>{authError('dns_not_ready', LOCALE)}</Callout>
        : (
          <>
            {d.usesAyonDns ? <Records domainId={d.id} /> : <Callout>{authError('dns_external_ns', LOCALE)}</Callout>}
            <Nameservers domain={d} onSaved={() => setVersion((v) => v + 1)} />
          </>
        )}
    </PageBody>
  );
}

type Draft = { type: DnsRecordType; name: string; value: string; ttl: string; priority: string };
const emptyDraft: Draft = { type: 'A', name: '@', value: '', ttl: '3600', priority: '10' };

function Records({ domainId }: { domainId: string }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useLoad(() => loadRecords(domainId), [domainId, version]);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [removing, setRemoving] = useState<DnsRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const changed = (text: string) => { setNotice(text); setVersion((v) => v + 1); };
  async function remove() {
    if (!removing) return;
    setActionError(null);
    try {
      await ayon('DELETE /v1/domains/:id/records/:recordId', { params: { id: domainId, recordId: removing.id } });
      setRemoving(null);
      changed(at('dnsDeleted', LOCALE));
    } catch (e) { setRemoving(null); setActionError(formError(e).message); }
  }

  return (
    <Section title={at('dnsRecordsTitle', LOCALE)}
      actions={<Button size="sm" onClick={() => { setNotice(null); setEditing({ id: null, draft: emptyDraft }); }}>{at('dnsNewRecord', LOCALE)}</Button>}>
      {notice && <Panel><Callout tone="ok">{notice}</Callout></Panel>}
      {(error || actionError) && <Panel><Callout tone="bad">{actionError ?? error?.message}</Callout></Panel>}
      {data && data.length === 0 && <Panel><EmptyState title={at('dnsRecordsEmpty', LOCALE)} /></Panel>}
      {data && data.length > 0 && (
        <Table minWidth={720}>
          <thead>
            <Tr>
              <Th>{at('dnsColType', LOCALE)}</Th><Th>{at('dnsColName', LOCALE)}</Th><Th>{at('dnsColValue', LOCALE)}</Th>
              <Th>{at('dnsColTtl', LOCALE)}</Th><Th>{at('dnsColPriority', LOCALE)}</Th><Th className="relative"><span className="sr-only">{at('dnsEditRecord', LOCALE)}</span></Th>
            </Tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <Tr key={r.id}>
                <Td className="font-semibold">{r.type}</Td>
                <Td className="break-all">{r.name}</Td>
                <Td className="max-w-80 break-all font-mono text-sm">{r.value}</Td>
                <Td>{ttlLabel(r.ttl)}</Td>
                <Td>{r.priority ?? '—'}</Td>
                <Td>
                  <span className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => { setNotice(null); setEditing({ id: r.id, draft: { type: r.type, name: r.name, value: r.value, ttl: String(r.ttl), priority: String(r.priority ?? 10) } }); }}>
                      {at('dnsEditRecord', LOCALE)}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setRemoving(r)}>{at('dnsDelete', LOCALE)}</Button>
                  </span>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing && (
        <RecordDialog domainId={domainId} recordId={editing.id} initial={editing.draft}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); changed(at('dnsSaved', LOCALE)); }} />
      )}
      <Dialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }} title={at('dnsDelete', LOCALE)}
        description={removing ? at('dnsDeleteConfirm', LOCALE, { type: removing.type, name: removing.name }) : undefined}
        footer={<Button variant="danger" onClick={() => void remove()}>{at('dnsDelete', LOCALE)}</Button>} />
    </Section>
  );
}

const ttlLabel = (ttl: number) => (String(ttl) in dnsTtlLabel ? dnsTtlLabel[String(ttl) as keyof typeof dnsTtlLabel][LOCALE] : `${ttl}`);

/** Новая запись или изменение: тип, имя (@ — корень), значение, TTL, приоритет у MX. Проверяет сервер, ошибка — у своего поля. */
function RecordDialog({ domainId, recordId, initial, onClose, onSaved }: { domainId: string; recordId: string | null; initial: Draft; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Draft>(initial);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFields({}); setError('');
    const body = { type: v.type, name: v.name.trim(), value: v.value.trim(), ttl: Number(v.ttl), priority: v.type === 'MX' ? Number(v.priority) : null };
    try {
      if (recordId) await ayon('PATCH /v1/domains/:id/records/:recordId', { params: { id: domainId, recordId }, body });
      else await ayon('POST /v1/domains/:id/records', { params: { id: domainId }, body });
      onSaved();
    } catch (err) {
      const r = recordError(err);
      setFields(r.fields);
      setError(r.message);
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={at(recordId ? 'dnsEditRecord' : 'dnsNewRecord', LOCALE)}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={at('dnsColType', LOCALE)} error={fields.type}>
            <Select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as DnsRecordType })}>
              {DnsRecordType.options.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label={at('dnsColTtl', LOCALE)} error={fields.ttl}>
            <Select value={v.ttl} onChange={(e) => setV({ ...v, ttl: e.target.value })}>
              {DNS_TTLS.map((t) => <option key={t} value={String(t)}>{ttlLabel(t)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={at('dnsColName', LOCALE)} hint={at('dnsNameHint', LOCALE)} error={fields.name}>
          <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoCapitalize="off" spellCheck={false} />
        </Field>
        <Field label={at('dnsColValue', LOCALE)} error={fields.value}>
          <Input value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} autoCapitalize="off" spellCheck={false} />
        </Field>
        {v.type === 'MX' && (
          <Field label={at('dnsColPriority', LOCALE)} error={fields.priority}>
            <Input value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value })} inputMode="numeric" />
          </Field>
        )}
        <Button type="submit" loading={busy}>{at('dnsSave', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}

/** «Серверы имён»: DNS AYON или 2–4 своих. Смена уходит задачей в реестр; таблица записей прячется сразу. */
function Nameservers({ domain, onSaved }: { domain: DomainItem; onSaved: () => void }) {
  const [mode, setMode] = useState<'ayon' | 'custom'>(domain.usesAyonDns ? 'ayon' : 'custom');
  const [hosts, setHosts] = useState<string[]>(domain.usesAyonDns ? ['', ''] : [...domain.nameservers]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setSaved(false);
    try {
      const body = mode === 'ayon' ? { mode: 'ayon' as const } : { mode: 'custom' as const, hosts: hosts.map((h) => h.trim()).filter(Boolean) };
      await ayon('PUT /v1/domains/:id/nameservers', { params: { id: domain.id }, body });
      setSaved(true);
      onSaved();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  return (
    <Section title={at('nsTitle', LOCALE)}>
      <Panel>
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          {saved && <Callout tone="ok">{at('nsSaved', LOCALE)}</Callout>}
          <RadioCardGroup label={at('nsTitle', LOCALE)} value={mode} onValueChange={(m) => { setMode(m as 'ayon' | 'custom'); setSaved(false); }}
            items={[{ value: 'ayon', label: at('nsModeAyon', LOCALE), description: 'ns1.ayon.tj, ns2.ayon.tj' }, { value: 'custom', label: at('nsModeCustom', LOCALE) }]} />
          {mode === 'custom' && (
            <div className="flex flex-col gap-3">
              {hosts.map((h, i) => (
                <Field key={i} label={at('nsHost', LOCALE, { n: String(i + 1) })} error={i === 0 ? error : undefined}>
                  <Input value={h} onChange={(e) => setHosts(hosts.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`ns${i + 1}.example.com`} autoCapitalize="off" spellCheck={false} />
                </Field>
              ))}
              {hosts.length < 4 && <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setHosts([...hosts, ''])}>{at('nsAdd', LOCALE)}</Button>}
            </div>
          )}
          {mode === 'ayon' && error && <Callout tone="bad">{error}</Callout>}
          <Button type="submit" loading={busy} className="self-start">{mode === 'ayon' && !domain.usesAyonDns ? at('nsBackToAyon', LOCALE) : at('dnsSave', LOCALE)}</Button>
        </form>
      </Panel>
    </Section>
  );
}
