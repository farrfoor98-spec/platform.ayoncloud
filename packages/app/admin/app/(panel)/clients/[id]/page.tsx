'use client';
/**
 * Карточка клиента (change add-admin-clients, spec admin-clients → Client card, Client audit tab, Phone/Bank details visibility by role,
 * Account restriction by administrator). Полный телефон и реквизиты — по кнопке «Показать» у бухгалтера и администратора, показ пишется в аудит;
 * инженер и модератор видят маску. Ограничить аккаунт может только администратор.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Badge, Breadcrumbs, Button, Callout, DataRow, Dialog, EmptyState, Field, Money, PageBody, PageHeader, Panel, SecretField, Section, StatusPill, Table, Tabs, Td, Textarea, Th, Tr, formatMoney, ticketTime,
} from '@ayon/ui';
import { accountReviewStatusLabel, at, clientAuditActionText, productKindLabel } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../../_lib/api';
import { useMe } from '../../../_lib/me';
import { AccountDocuments, loadDocuments, type AccountDocument } from '../../../_lib/documents';
import { ResetTotp } from '../../../_lib/two-factor';

const loadCard = (id: string) => ayon('GET /v1/admin/accounts/:id', { params: { id } });
const loadAudit = (id: string) => ayon('GET /v1/admin/accounts/:id/audit', { params: { id } });
const loadIdentity = (id: string) => ayon('GET /v1/admin/accounts/:id/identity', { params: { id } });
type Card = Awaited<ReturnType<typeof loadCard>>;
type Member = Card['members'][number];

const when = (d: Date | string) => ticketTime(new Date(d).toISOString());
const MEMBER_ROLE = { owner: 'memberOwner', member: 'memberMember', billing: 'memberBilling' } as const;

export default function ClientCardPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  // те же правила, что canRevealContacts / canRestrictAccount в @ayon/domain; сервер проверяет их сам
  const revealer = me.role === 'admin' || me.role === 'accountant';
  const isAdmin = me.role === 'admin';
  const seesPassport = isAdmin || me.role === 'moderator';
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try { setCard(await loadCard(id)); setError(''); } catch (e) { setError(formError(e).message || at('clientsError', LOCALE)); }
  }, [id]);
  useEffect(() => { void reload(); }, [reload]);

  const crumbs = <Breadcrumbs locale={LOCALE} items={[{ label: at('clientsTitle', LOCALE), href: '/clients' }, { label: card?.name ?? '…' }]} />;
  if (!card) {
    return (
      <PageBody>
        {crumbs}
        {error ? <Callout tone="bad">{error}</Callout> : <Panel><div className="flex flex-col gap-3" aria-hidden>{[0, 1, 2, 3].map((i) => <div key={i} className="h-8 animate-pulse rounded-md bg-subtle" />)}</div></Panel>}
      </PageBody>
    );
  }

  return (
    <PageBody>
      {crumbs}
      <PageHeader
        title={card.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {at(card.kind === 'company' ? 'company' : 'privatePerson', LOCALE)}
            {card.taxId && <span>· {at('taxId', LOCALE)} {card.taxId}</span>}
            {card.debt > 0 && <Badge tone="bad">{at('clientDebt', LOCALE, { amount: formatMoney(card.debt, LOCALE) })}</Badge>}
            {card.restriction && <Badge tone="bad">{at('clientRestricted', LOCALE)}</Badge>}
          </span>
        }
        actions={isAdmin && (card.restriction ? <Unrestrict id={card.id} onDone={reload} /> : <Restrict id={card.id} onDone={reload} />)}
      />
      {error && <Callout tone="bad">{error}</Callout>}
      {card.restriction && (
        <Callout tone="bad">
          {at('restrictedCallout', LOCALE, { reason: card.restriction.reason })}
          <div className="text-sm">{at('restrictedBy', LOCALE, { who: card.restriction.by ?? at('actorSystem', LOCALE), when: when(card.restriction.at) })}</div>
        </Callout>
      )}
      <Tabs label={card.name} items={[
        { value: 'overview', label: at('tabOverview', LOCALE), content: <Overview card={card} revealer={revealer} /> },
        { value: 'members', label: at('tabMembers', LOCALE), content: <Members card={card} revealer={revealer} isAdmin={isAdmin} seesPassport={seesPassport} onChange={reload} /> },
        { value: 'services', label: at('tabServices', LOCALE), content: <Services card={card} /> },
        { value: 'invoices', label: at('tabInvoices', LOCALE), content: <Invoices card={card} /> },
        { value: 'tickets', label: at('tabTickets', LOCALE), content: <Tickets card={card} /> },
        { value: 'audit', label: at('tabAudit', LOCALE), content: <Audit id={card.id} /> },
      ]} />
    </PageBody>
  );
}

function Overview({ card, revealer }: { card: Card; revealer: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section><Panel className="flex-1">
        <DataRow label={at('reviewStatusTitle', LOCALE)}>{accountReviewStatusLabel[card.reviewStatus][LOCALE]}</DataRow>
        {card.legalAddress && <DataRow label={at('legalAddress', LOCALE)}>{card.legalAddress}</DataRow>}
        <DataRow label={at('colClientServices', LOCALE)}>{card.services}</DataRow>
        <DataRow label={at('colPaidYear', LOCALE)}><Money dirams={card.paidYear} locale={LOCALE} /></DataRow>
        <DataRow label={at('colBalance', LOCALE)}><Money dirams={card.balance} locale={LOCALE} /></DataRow>
      </Panel></Section>
      {revealer && card.hasBankDetails !== null && (
        <Section><Panel className="flex-1">
          <h2 className="mb-2 text-md font-semibold text-ink">{at('bankDetailsTitle', LOCALE)}</h2>
          {card.hasBankDetails
            ? <SecretField label={at('bankDetailsTitle', LOCALE)} onReveal={async () => {
                const { bank } = await ayon('POST /v1/admin/accounts/:id/reveal', { params: { id: card.id }, body: { field: 'bank' } });
                return bank ? [bank.bankName, `${at('bic', LOCALE)} ${bank.bic}`, `${at('bankAccount', LOCALE)} ${bank.account}`, bank.corrAccount ? `${at('corrAccount', LOCALE)} ${bank.corrAccount}` : ''].filter(Boolean).join(' · ') : '—';
              }} />
            : <p className="text-base text-muted">{at('bankDetailsEmpty', LOCALE)}</p>}
        </Panel></Section>
      )}
    </div>
  );
}

function Members({ card, revealer, isAdmin, seesPassport, onChange }: { card: Card; revealer: boolean; isAdmin: boolean; seesPassport: boolean; onChange: () => Promise<void> }) {
  const [error, setError] = useState('');
  async function act(fn: () => Promise<unknown>) {
    setError('');
    try { await fn(); await onChange(); } catch (e) { setError(formError(e).message); }
  }
  return (
    <div className="flex flex-col gap-4">
      {error && <Callout tone="bad">{error}</Callout>}
      {seesPassport && (
        <div className="flex flex-wrap gap-2">
          {card.kind === 'person' && <Passport accountId={card.id} />}
          <Documents accountId={card.id} />
        </div>
      )}
      {card.members.map((m) => (
        <Section key={m.id}><Panel className="flex-1">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">{m.fullName}</span>
              <Badge tone="mute">{at(MEMBER_ROLE[m.memberRole], LOCALE)}</Badge>
              {m.blocked && <Badge tone="bad">{at('blocked', LOCALE)}</Badge>}
            </div>
            <DataRow label={at('email', LOCALE)}><span className="break-all">{m.email}</span></DataRow>
            {revealer && m.phoneMasked
              ? <SecretField label={`${at('phone', LOCALE)} · ${m.phoneMasked}`} onReveal={async () => (await ayon('POST /v1/admin/accounts/:id/reveal', { params: { id: card.id }, body: { field: 'phone', userId: m.id } })).phone ?? '—'} />
              : <DataRow label={at('phone', LOCALE)}>{m.phoneMasked ?? '—'}</DataRow>}
            <DataRow label={at('twoFactorTitle', LOCALE)}><Badge tone={m.totpEnabled ? 'ok' : 'mute'}>{at(m.totpEnabled ? 'enabled' : 'disabled', LOCALE)}</Badge></DataRow>
            {isAdmin && <MemberActions m={m} act={act} onChange={onChange} />}
          </div>
        </Panel></Section>
      ))}
    </div>
  );
}

/** Сброс второго фактора (с причиной, change add-2fa) и блокировка входа пользователя (spec staff-auth). */
function MemberActions({ m, act, onChange }: { m: Member; act: (fn: () => Promise<unknown>) => Promise<void>; onChange: () => Promise<void> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {m.totpEnabled && <ResetTotp userId={m.id} onDone={onChange} />}
      {m.blocked
        ? <Button size="sm" variant="secondary" onClick={() => act(() => ayon('POST /v1/admin/users/:id/unblock', { params: { id: m.id } }))}>{at('unblock', LOCALE)}</Button>
        : <Button size="sm" variant="danger" onClick={() => act(() => ayon('POST /v1/admin/users/:id/block', { params: { id: m.id } }))}>{at('block', LOCALE)}</Button>}
    </div>
  );
}

function Services({ card }: { card: Card }) {
  if (card.serviceList.length === 0) return <Section><Panel><EmptyState title={at('servicesNone', LOCALE)} /></Panel></Section>;
  return (
    <Section><Table minWidth={560}>
      <thead><Tr><Th>{at('colService', LOCALE)}</Th><Th>{at('colServiceKind', LOCALE)}</Th><Th>{at('colStatus', LOCALE)}</Th><Th>{at('colCreated', LOCALE)}</Th></Tr></thead>
      <tbody>
        {card.serviceList.map((s) => (
          <Tr key={s.id}>
            <Td className="break-all">{s.name}</Td>
            <Td>{productKindLabel[s.kind][LOCALE]}</Td>
            <Td><StatusPill kind="service" status={s.status} locale={LOCALE} /></Td>
            <Td>{when(s.createdAt)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table></Section>
  );
}

function Invoices({ card }: { card: Card }) {
  if (card.invoices.length === 0) return <Section><Panel><EmptyState title={at('invoicesNone', LOCALE)} /></Panel></Section>;
  return (
    <Section><Table minWidth={560}>
      <thead><Tr><Th>{at('colInvoice', LOCALE)}</Th><Th>{at('colDate', LOCALE)}</Th><Th className="text-right">{at('colSum', LOCALE)}</Th><Th>{at('colStatus', LOCALE)}</Th></Tr></thead>
      <tbody>
        {card.invoices.map((i) => (
          <Tr key={i.id}>
            <Td className="font-mono">{i.label}</Td>
            <Td>{when(i.createdAt)}</Td>
            <Td className="text-right"><Money dirams={i.total} locale={LOCALE} /></Td>
            <Td><StatusPill kind="invoice" status={i.status} locale={LOCALE} /></Td>
          </Tr>
        ))}
      </tbody>
    </Table></Section>
  );
}

function Tickets({ card }: { card: Card }) {
  if (card.tickets.length === 0) return <Section><Panel><EmptyState title={at('ticketsNone', LOCALE)} /></Panel></Section>;
  return (
    <Section><Table minWidth={560}>
      <thead><Tr><Th>{at('colTicketNo', LOCALE)}</Th><Th>{at('colSubject', LOCALE)}</Th><Th>{at('colTicketStatus', LOCALE)}</Th><Th>{at('colUpdatedAt', LOCALE)}</Th></Tr></thead>
      <tbody>
        {card.tickets.map((t) => (
          <Tr key={t.number}>
            <Td><Link href={`/tickets/${t.number}`} className="font-semibold text-brand hover:underline">№{t.number}</Link></Td>
            <Td className="max-w-80 break-words">{t.subject}</Td>
            <Td><StatusPill kind="ticket" status={t.status} locale={LOCALE} /></Td>
            <Td>{when(t.updatedAt)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table></Section>
  );
}

/** Журнал грузится при открытии вкладки (Tabs монтирует содержимое только активной). */
function Audit({ id }: { id: string }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadAudit>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { loadAudit(id).then(setRows, (e) => setError(formError(e).message)); }, [id]);
  if (error) return <Callout tone="bad">{error}</Callout>;
  if (!rows) return <div className="h-24 animate-pulse rounded-md bg-subtle" aria-hidden />;
  if (rows.length === 0) return <Section><Panel><EmptyState title={at('auditNone', LOCALE)} /></Panel></Section>;
  return (
    <Section><Table minWidth={560}>
      <thead><Tr><Th>{at('colAction', LOCALE)}</Th><Th>{at('colActor', LOCALE)}</Th><Th>{at('colWhen', LOCALE)}</Th></Tr></thead>
      <tbody>
        {rows.map((r) => (
          <Tr key={r.id}>
            <Td>{clientAuditActionText(r.action, LOCALE)}</Td>
            <Td>{r.actor ?? at('actorSystem', LOCALE)}</Td>
            <Td>{when(r.createdAt)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table></Section>
  );
}

function Restrict({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/admin/accounts/:id/block', { params: { id }, body: { reason } });
      setOpen(false); setReason('');
      await onDone();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('restrictTitle', LOCALE)} description={at('restrictLead', LOCALE)}
      trigger={<Button variant="danger">{at('restrictAccount', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={at('restrictReason', LOCALE)} error={error || undefined}>
          <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>
          <Button type="submit" variant="danger" loading={busy}>{at('restrictAccount', LOCALE)}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Unrestrict({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="secondary" loading={busy} onClick={async () => {
      setBusy(true);
      try { await ayon('POST /v1/admin/accounts/:id/unblock', { params: { id } }); await onDone(); } finally { setBusy(false); }
    }}>{at('unrestrictAccount', LOCALE)}</Button>
  );
}

/** Фото паспорта или шаҳодатнома: файлы запрашиваются после «Показать документы», каждый показ пишется в аудит. */
function Documents({ accountId }: { accountId: string }) {
  const [list, setList] = useState<AccountDocument[] | null>(null);
  const [error, setError] = useState('');
  return (
    <Dialog title={at('documentsTitle', LOCALE)} onOpenChange={(o) => { if (o) { setError(''); loadDocuments(accountId).then(setList, (e) => setError(formError(e).message)); } }}
      trigger={<Button size="sm" variant="ghost">{at('documentShow', LOCALE)}</Button>}>
      {error && <Callout tone="bad">{error}</Callout>}
      {list && <AccountDocuments accountId={accountId} documents={list} />}
    </Dialog>
  );
}

/** Паспорт загружается только при открытии — каждый показ пишется в аудит. */
function Passport({ accountId }: { accountId: string }) {
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof loadIdentity>> | undefined>(undefined);
  const [error, setError] = useState('');
  return (
    <Dialog title={at('passportNumber', LOCALE)} onOpenChange={(o) => { if (o && doc === undefined) loadIdentity(accountId).then(setDoc, (e) => setError(formError(e).message)); }}
      trigger={<Button size="sm" variant="ghost">{at('passportNumber', LOCALE)}</Button>}>
      {error && <Callout tone="bad">{error}</Callout>}
      {doc && (
        <div className="flex flex-col">
          <DataRow label={at('passportNumber', LOCALE)}>{doc.passportNumber}</DataRow>
          {doc.issuedBy && <DataRow label={at('passportIssuedBy', LOCALE)}>{doc.issuedBy}</DataRow>}
          <DataRow label={at('passportIssuedAt', LOCALE)}>{doc.issuedAt}</DataRow>
          <DataRow label={at('birthDate', LOCALE)}>{doc.birthDate}</DataRow>
        </div>
      )}
    </Dialog>
  );
}
