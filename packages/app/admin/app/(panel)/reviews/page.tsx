'use client';
/**
 * «Проверка клиентов» (spec account-moderation): очередь «На проверке» от самых давних; карточка с данными
 * и документами (паспорт загружается только при открытии — показ пишется в аудит), «Одобрить» и «Вернуть на исправление» с комментарием.
 * Доступно модератору и администратору.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, DataRow, Dialog, EmptyState, Field, PageBody, PageHeader, Panel, Section, Table, Td, Textarea, Th, Tr } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { AccountDocuments, documentsComplete } from '../../_lib/documents';

const loadQueue = () => ayon('GET /v1/admin/reviews', {});
type Item = Awaited<ReturnType<typeof loadQueue>>[number];
const loadCard = (id: string) => ayon('GET /v1/admin/reviews/:id', { params: { id } });
type Card = Awaited<ReturnType<typeof loadCard>>;

const when = (d: Date) => new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(d);

export default function ReviewsPage() {
  const [list, setList] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try { setList(await loadQueue()); } catch (e) { setError(formError(e).message); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  return (
    <PageBody>
      <PageHeader title={at('reviewsTitle', LOCALE)} subtitle={at('reviewsLead', LOCALE)} />
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <Section><Panel><EmptyState title={at('reviewsEmpty', LOCALE)} /></Panel></Section>}
      {list && list.length > 0 && (
        <Section><Table minWidth={980}>
          <thead><Tr><Th>{at('accountType', LOCALE)}</Th><Th>{at('owner', LOCALE)}</Th><Th>{at('phone', LOCALE)}</Th><Th>{at('email', LOCALE)}</Th><Th>{at('submittedAt', LOCALE)}</Th><Th /></Tr></thead>
          <tbody>
            {list.map((a) => (
              <Tr key={a.id}>
                <Td>{a.kind === 'company' ? `${a.name}${a.taxId ? ` · ${at('taxId', LOCALE)} ${a.taxId}` : ''}` : at('privatePerson', LOCALE)}</Td>
                <Td>{a.owner.fullName}</Td>
                <Td>{a.owner.phone ?? '—'}</Td>
                <Td>{a.owner.email}</Td>
                <Td>{when(a.submittedAt)}</Td>
                <Td><div className="flex justify-end"><Review item={a} onDone={reload} /></div></Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
    </PageBody>
  );
}

function Review({ item, onDone }: { item: Item; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null>(null);
  const [comment, setComment] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'approve' | 'return' | null>(null);

  function onOpenChange(o: boolean) {
    setOpen(o);
    if (o && !card) loadCard(item.id).then(setCard, (e) => setError(formError(e).message));
  }
  async function decide(kind: 'approve' | 'return', e?: FormEvent) {
    e?.preventDefault();
    setBusy(kind); setError(''); setFields({});
    try {
      if (kind === 'approve') await ayon('POST /v1/admin/reviews/:id/approve', { params: { id: item.id } });
      else await ayon('POST /v1/admin/reviews/:id/return', { params: { id: item.id }, body: { comment } });
      setOpen(false);
      await onDone();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(null); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={item.kind === 'company' ? item.name : item.owner.fullName}
      trigger={<Button size="sm" variant="secondary">{at('open', LOCALE)}</Button>}>
      <div className="flex flex-col gap-4">
        {error && <Callout tone="bad">{error}</Callout>}
        {card && (
          <div className="flex flex-col">
            <DataRow label={at(card.kind === 'company' ? 'contactName' : 'fullName', LOCALE)}>{card.fullName}</DataRow>
            <DataRow label={at('email', LOCALE)}>{card.email}</DataRow>
            <DataRow label={at('phone', LOCALE)}>{card.phone ?? '—'}</DataRow>
            {card.company && (
              <>
                <DataRow label={at('companyName', LOCALE)}>{card.company.name}</DataRow>
                <DataRow label={at('taxId', LOCALE)}>{card.company.taxId}</DataRow>
                <DataRow label={at('legalAddress', LOCALE)}>{card.company.legalAddress}</DataRow>
              </>
            )}
            {card.person && (
              <>
                <DataRow label={at('passportNumber', LOCALE)}>{card.person.passportNumber}</DataRow>
                {card.person.issuedBy && <DataRow label={at('passportIssuedBy', LOCALE)}>{card.person.issuedBy}</DataRow>}
                <DataRow label={at('passportIssuedAt', LOCALE)}>{card.person.issuedAt}</DataRow>
                <DataRow label={at('birthDate', LOCALE)}>{card.person.birthDate}</DataRow>
              </>
            )}
            <DataRow label={at('submittedAt', LOCALE)}>{when(card.submittedAt)}</DataRow>
          </div>
        )}
        {card && <AccountDocuments accountId={card.id} documents={card.documents} />}
        <form onSubmit={(e) => decide('return', e)} className="flex flex-col gap-3" noValidate>
          <Field label={at('reviewComment', LOCALE)} error={fields.comment}>
            <Textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="button" loading={busy === 'approve'} disabled={!!busy || !card || !documentsComplete(card.kind, card.documents)} onClick={() => decide('approve')}>{at('approve', LOCALE)}</Button>
            <Button type="submit" variant="secondary" loading={busy === 'return'} disabled={!!busy || !card}>{at('returnForFix', LOCALE)}</Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
