'use client';
/**
 * Задачи по доменам в «Очереди выдачи» (change add-domain-ordering, spec service-provisioning → Domain tasks in the queue).
 * Регистрация: «Показать данные владельца» (каждый показ — в аудит), «Зарегистрирован» с датой окончания, «Имя занято» с подтверждением суммы.
 * Продление: «Продлён» с новой датой. Серверы имён: «Готово». Истёкшие домены: «Удалён из реестра» — только администратор.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, DataRow, Dialog, Field, Input, Money, Section, Table, Td, Th, Tr } from '@ayon/ui';
import { at, domainTaskKindLabel, formatMoney } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { tjDate } from '../../_lib/billing';

type Task = Awaited<ReturnType<typeof loadQueue>>[number];
type DomainTask = NonNullable<Task['domain']>;
const loadQueue = () => ayon('GET /v1/admin/provisioning-tasks', {});
const loadExpired = () => ayon('GET /v1/admin/domains/expired', {});
type Registrant = Awaited<ReturnType<typeof loadRegistrant>>;
const loadRegistrant = (id: string) => ayon('GET /v1/admin/provisioning-tasks/:id/registrant', { params: { id } });

/** Название задачи: «Регистрация · pamir-trade.tj». */
export const domainTaskTitle = (d: DomainTask) => at('domainTaskTitle', LOCALE, { kind: domainTaskKindLabel[d.kind][LOCALE], domain: d.fqdn });

/** Что сделать в реестре: сумма и срок, текущая дата окончания или новые NS. */
export function DomainTaskDetails({ d }: { d: DomainTask }) {
  if (d.kind === 'nameservers') return <span className="text-sm">{at('domainTaskNewNs', LOCALE)}: <span className="font-mono">{d.nameservers.join(', ')}</span></span>;
  return (
    <span className="flex flex-col text-sm">
      {d.price !== null && <span><Money dirams={d.price} locale={LOCALE} /> · {at('domainOneYear', LOCALE)}</span>}
      {d.expiresAt && <span className="text-muted">{at('domainCurrentExpiry', LOCALE, { date: tjDate(d.expiresAt) })}</span>}
      {d.invoiceNumber !== null && <span className="text-muted">{at('invoice', LOCALE)} №{d.invoiceNumber}</span>}
    </span>
  );
}

/** Кнопки задачи по домену. onDone — задача закрыта (или уже закрыта другим сотрудником — 409). */
export function DomainTaskActions({ task, onDone }: { task: Task; onDone: (notice: string) => void }) {
  const d = task.domain!;
  return (
    <span className="flex flex-wrap justify-end gap-2">
      {d.kind === 'register' && <ShowRegistrant taskId={task.id} />}
      {d.kind === 'register' && <CompleteWithDate task={task} outcome="registered" label={at('domainTaskRegistered', LOCALE)} onDone={onDone} />}
      {d.kind === 'register' && <ConfirmOutcome task={task} outcome="taken" label={at('domainTaskTaken', LOCALE)} variant="secondary"
        question={at('domainTaskTakenConfirm', LOCALE, { amount: formatMoney(d.price ?? 0, LOCALE) })} onDone={onDone} />}
      {d.kind === 'renew' && <CompleteWithDate task={task} outcome="renewed" label={at('domainTaskRenewed', LOCALE)} onDone={onDone} />}
      {d.kind === 'nameservers' && <ConfirmOutcome task={task} outcome="ns_set" label={at('domainTaskNsDone', LOCALE)} question={`${at('domainTaskNewNs', LOCALE)}: ${d.nameservers.join(', ')}`} onDone={onDone} />}
    </span>
  );
}

/** Дата по умолчанию — через год от текущей даты окончания (или от сегодня); сотрудник сверяет её с панелью реестра. */
function nextYear(iso: string | null): string {
  const base = iso && new Date(iso) > new Date() ? new Date(iso) : new Date();
  base.setFullYear(base.getFullYear() + 1);
  return base.toISOString().slice(0, 10);
}

function CompleteWithDate({ task, outcome, label, onDone }: { task: Task; outcome: 'registered' | 'renewed'; label: string; onDone: (n: string) => void }) {
  const d = task.domain!;
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => nextYear(d.expiresAt));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      // Конец дня по Душанбе: дата из панели реестра — календарная.
      await ayon('POST /v1/admin/provisioning-tasks/:id/complete-domain', { params: { id: task.id }, body: { outcome, expiresAt: new Date(`${date}T23:59:00+05:00`).toISOString() } });
      setOpen(false);
      onDone(`${label}: ${d.fqdn}`);
    } catch (err) {
      const f = formError(err);
      setError(f.fields.expiresAt ?? f.message);
      if (f.status === 409) onDone(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setError(''); }} title={label} description={domainTaskTitle(d)}
      trigger={<Button size="sm">{label}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {d.expiresAt && <p className="text-base text-muted">{at('domainCurrentExpiry', LOCALE, { date: tjDate(d.expiresAt) })}</p>}
        <Field label={at('domainTaskExpiry', LOCALE)} error={error}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>
          <Button type="submit" loading={busy}>{label}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmOutcome({ task, outcome, label, question, variant = 'primary', onDone }: {
  task: Task; outcome: 'taken' | 'ns_set'; label: string; question: string; variant?: 'primary' | 'secondary'; onDone: (n: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/admin/provisioning-tasks/:id/complete-domain', { params: { id: task.id }, body: { outcome } });
      setOpen(false);
      onDone(`${label}: ${task.domain!.fqdn}`);
    } catch (err) {
      const f = formError(err);
      setError(f.message);
      if (f.status === 409) onDone(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setError(''); }} title={label} description={question}
      trigger={<Button size="sm" variant={variant}>{label}</Button>}
      footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button><Button loading={busy} onClick={() => void confirm()}>{label}</Button></>}>
      {error && <Callout tone="bad">{error}</Callout>}
    </Dialog>
  );
}

/** Данные владельца — отдельным запросом при открытии; в очереди их нет. */
function ShowRegistrant({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Registrant | null>(null);
  const [error, setError] = useState('');
  async function show(o: boolean) {
    setOpen(o);
    if (!o) { setData(null); return; }
    setError('');
    try { setData(await loadRegistrant(taskId)); } catch (e) { setError(formError(e).message); }
  }
  const c = data?.contact;
  return (
    <Dialog open={open} onOpenChange={(o) => void show(o)} title={at('domainRegistrantTitle', LOCALE)} description={data?.fqdn}
      trigger={<Button size="sm" variant="secondary">{at('domainShowRegistrant', LOCALE)}</Button>}>
      {error && <Callout tone="bad">{error}</Callout>}
      {c?.kind === 'company' && (
        <div className="flex flex-col">
          <DataRow label={at('companyName', LOCALE)}>{c.name}</DataRow>
          <DataRow label={at('taxId', LOCALE)}>{c.taxId}</DataRow>
          <DataRow label={at('legalAddress', LOCALE)}>{c.legalAddress}</DataRow>
          {c.contactName && <DataRow label={at('fullName', LOCALE)}>{c.contactName}</DataRow>}
          {c.phone && <DataRow label={at('phone', LOCALE)}>{c.phone}</DataRow>}
        </div>
      )}
      {c?.kind === 'person' && (
        <div className="flex flex-col">
          <DataRow label={at('fullName', LOCALE)}>{c.fullName}</DataRow>
          <DataRow label={at('phone', LOCALE)}>{c.phone}</DataRow>
          <DataRow label={at('passportNumber', LOCALE)}>{c.passport.passportNumber}</DataRow>
          {c.passport.issuedBy && <DataRow label={at('passportIssuedBy', LOCALE)}>{c.passport.issuedBy}</DataRow>}
          <DataRow label={at('passportIssuedAt', LOCALE)}>{c.passport.issuedAt}</DataRow>
          <DataRow label={at('birthDate', LOCALE)}>{c.passport.birthDate}</DataRow>
        </div>
      )}
    </Dialog>
  );
}

/** Истёкшие домены: «Удалён из реестра» — администратор, после проверки в панели реестра. */
export function ExpiredDomains({ isAdmin, onNotice }: { isAdmin: boolean; onNotice: (n: string) => void }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof loadExpired>> | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => loadExpired().then(setItems, (e) => setError(formError(e).message)), []);
  useEffect(() => { void reload(); }, [reload]);
  if (!items?.length && !error) return null;
  return (
    <Section title={at('expiredDomainsTitle', LOCALE)}>
      {error && <Callout tone="bad">{error}</Callout>}
      {items && items.length > 0 && (
        <Table minWidth={640}>
          <thead><Tr><Th>{at('colDomain', LOCALE)}</Th><Th>{at('colClient', LOCALE)}</Th><Th>{at('colExpires', LOCALE)}</Th><Th /></Tr></thead>
          <tbody>
            {items.map((d) => (
              <Tr key={d.id}>
                <Td className="font-semibold">{d.fqdn}</Td>
                <Td>{d.accountName}</Td>
                <Td>{tjDate(d.expiresAt)}</Td>
                <Td className="text-right">{isAdmin && <MarkDeleted id={d.id} fqdn={d.fqdn} onDone={() => { onNotice(`${at('domainMarkDeleted', LOCALE)}: ${d.fqdn}`); void reload(); }} />}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Section>
  );
}

function MarkDeleted({ id, fqdn, onDone }: { id: string; fqdn: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/admin/domains/:id/delete', { params: { id } });
      setOpen(false);
      onDone();
    } catch (e) { setError(formError(e).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('domainMarkDeleted', LOCALE)} description={at('domainMarkDeletedConfirm', LOCALE, { domain: fqdn })}
      trigger={<Button size="sm" variant="secondary">{at('domainMarkDeleted', LOCALE)}</Button>}
      footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button><Button variant="danger" loading={busy} onClick={() => void confirm()}>{at('domainMarkDeleted', LOCALE)}</Button></>}>
      {error && <Callout tone="bad">{error}</Callout>}
    </Dialog>
  );
}
