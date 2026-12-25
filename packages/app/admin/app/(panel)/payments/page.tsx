'use client';
/**
 * «Платежи» (F-AdminPayments; change add-manual-billing, spec billing «Admin payments screen» и «Manual transfer confirmation»).
 * Счета, неоплаченные сверху; поиск по номеру счёта или клиенту. Подтверждает перевод бухгалтер или администратор.
 */
import { useState, type FormEvent } from 'react';
import { Button, Callout, Dialog, EmptyState, Field, Input, Money, PageBody, PageHeader, Panel, Section, StatusPill, Table, Td, Th, Tr } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';
import { parseSomoni, somoniInput, tjDate, usePagedList } from '../../_lib/billing';

const load = (f: { q: string }, offset: number) => ayon('GET /v1/admin/invoices', { query: { q: f.q, offset } });
type Row = Awaited<ReturnType<typeof load>>['items'][number];

export default function PaymentsPage() {
  const me = useMe();
  const canConfirm = me.role === 'accountant' || me.role === 'admin';
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const list = usePagedList(load, { q });
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  function search(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setQ(input.trim());
  }

  return (
    <PageBody>
      <PageHeader title={at('paymentsTitle', LOCALE)} subtitle={at('paymentsLead', LOCALE)} />
      <Section>
      <form onSubmit={search} className="flex max-w-xl gap-2 px-2 pb-3 pt-2" role="search">
        <Input aria-label={at('searchInvoices', LOCALE)} placeholder={at('searchInvoices', LOCALE)} value={input} onChange={(e) => setInput(e.target.value)} />
        <Button type="submit" size="lg" loading={list.busy}>{at('search', LOCALE)}</Button>
      </form>
      {notice && <Callout tone={notice.tone}>{notice.text}</Callout>}
      {list.error && <Callout tone="bad">{list.error}</Callout>}
      {list.items && list.items.length === 0 && <Panel><EmptyState title={at(q ? 'invoicesNotFound' : 'invoicesEmpty', LOCALE)} /></Panel>}
      {list.items && list.items.length > 0 && (
        <Table minWidth={920}>
          <thead>
            <Tr>
              <Th>{at('colInvoice', LOCALE)}</Th>
              <Th>{at('colClient', LOCALE)}</Th>
              <Th>{at('colOrder', LOCALE)}</Th>
              <Th className="text-right">{at('colSum', LOCALE)}</Th>
              <Th className="text-right">{at('amountDue', LOCALE)}</Th>
              <Th>{at('colStatus', LOCALE)}</Th>
              <Th>{at('colDue', LOCALE)}</Th>
              <Th />
            </Tr>
          </thead>
          <tbody>
            {list.items.map((i) => (
              <Tr key={i.id}>
                <Td className="font-semibold">{i.label}<span className="block text-sm font-normal text-muted">{tjDate(i.createdAt)}</span></Td>
                <Td>{i.account.name}</Td>
                <Td>{i.orderNumber ? at('orderNo', LOCALE, { n: String(i.orderNumber) }) : '—'}</Td>
                <Td className="text-right"><Money dirams={i.total} locale={LOCALE} /></Td>
                <Td className="text-right">{i.status === 'open' ? <Money dirams={i.amountDue} locale={LOCALE} /> : '—'}</Td>
                <Td><StatusPill kind="invoice" status={i.status} locale={LOCALE} /></Td>
                <Td>{i.status === 'open' && i.dueAt ? tjDate(i.dueAt) : i.paidAt ? tjDate(i.paidAt) : '—'}</Td>
                <Td className="text-right">
                  {canConfirm && i.status === 'open' && <ConfirmPayment invoice={i} onDone={(n) => { setNotice(n); void list.reload(); }} />}
                </Td>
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

/** Диалог «Подтвердить оплату»: сумма (сомони) и номер платёжки; предупреждение, если сумма меньше или больше суммы к оплате. */
function ConfirmPayment({ invoice, onDone }: { invoice: Row; onDone: (n: { tone: 'ok' | 'warn'; text: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(somoniInput(invoice.amountDue || invoice.total));
  const [doc, setDoc] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ amount?: string; documentNumber?: string; form?: string; already?: string }>({});
  const dirams = parseSomoni(amount);
  const due = invoice.amountDue;
  const hint = dirams === null ? null : dirams < due ? at('amountLess', LOCALE) : dirams > due ? at('amountMore', LOCALE) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (dirams === null) next.amount = at('amountInvalid', LOCALE);
    if (!doc.trim()) next.documentNumber = authError('field_required', LOCALE);
    setErrors(next);
    if (next.amount || next.documentNumber) return;
    setBusy(true);
    try {
      const r = await ayon('POST /v1/admin/invoices/:id/payments', { params: { id: invoice.id }, body: { amount: dirams!, documentNumber: doc.trim() } });
      if (r.alreadyRecorded) {
        setErrors({ already: at('alreadyRecorded', LOCALE, { label: r.invoice.label }) });
        return;
      }
      setOpen(false);
      onDone(r.settled
        ? { tone: 'ok', text: at('paymentSettled', LOCALE, { label: r.invoice.label }) }
        : { tone: 'warn', text: at('paymentPartial', LOCALE, { label: r.invoice.label }) });
    } catch (err) {
      const f = formError(err);
      setErrors({ form: f.message, amount: f.fields.amount, documentNumber: f.fields.documentNumber });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setErrors({}); setAmount(somoniInput(invoice.amountDue || invoice.total)); setDoc(''); } }}
      title={at('confirmPayment', LOCALE)}
      description={at('confirmPaymentLead', LOCALE, { label: invoice.label, client: invoice.account.name })}
      trigger={<Button size="sm">{at('confirmPayment', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1 text-base">
          <span>{at('amountDue', LOCALE)}: <Money dirams={due} locale={LOCALE} /></span>
          {invoice.account.balance > 0 && <span className="text-muted">{at('onBalance', LOCALE)}: <Money dirams={invoice.account.balance} locale={LOCALE} /></span>}
        </div>
        <Field label={at('paymentAmount', LOCALE)} error={errors.amount} hint={hint ?? undefined}>
          <Input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={at('documentNumber', LOCALE)} error={errors.documentNumber}>
          <Input autoComplete="off" maxLength={64} value={doc} onChange={(e) => setDoc(e.target.value)} />
        </Field>
        {errors.already && <Callout tone="warn">{errors.already}</Callout>}
        {errors.form && <Callout tone="bad">{errors.form}</Callout>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>
          <Button type="submit" loading={busy}>{at('confirmPayment', LOCALE)}</Button>
        </div>
      </form>
    </Dialog>
  );
}
