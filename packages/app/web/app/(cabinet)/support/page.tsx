'use client';
/**
 * «Поддержка» (change add-support-tickets, spec support → Create a ticket): список обращений по артборду F-Support,
 * диалог «Новое обращение» и ссылка «Написать в Telegram». ?new=1&subject=… — открыть диалог с темой (из закрытого обращения).
 */
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AttachmentPicker, Breadcrumbs, Button, Callout, Dialog, EmptyState, Field, Input, PageBody, PageHeader, Panel, Section, Select, StatusPill, Table, Td, Textarea, Th, Tr,
  buttonClasses, readyAttachmentIds, type PickedFile,
} from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { tjDate, useLoad } from '../../_lib/billing';
import { loadServices, SUPPORT_TELEGRAM_URL } from '../../_lib/services';
import { loadTickets, uploadFile } from '../../_lib/support';
import { useAccount } from '../../_lib/account';
import { ReviewBanner } from '../../_lib/review';

export default function SupportPage() {
  return <Suspense><Support /></Suspense>;
}

function Support() {
  const sp = useSearchParams();
  const router = useRouter();
  const { account } = useAccount();
  const { data, error } = useLoad(loadTickets, []);
  const [open, setOpen] = useState(false);
  const approved = account?.reviewStatus === 'approved';
  useEffect(() => { if (sp.get('new') === '1' && approved) setOpen(true); }, [sp, approved]);

  const newButton = approved && <Button onClick={() => setOpen(true)}>{at('ticketNew', LOCALE)}</Button>;
  const telegram = SUPPORT_TELEGRAM_URL && (
    <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noreferrer" className={buttonClasses({ variant: 'secondary' })}>{at('supportTelegram', LOCALE)}</a>
  );
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('supportTitle', LOCALE) }]} />
      <PageHeader title={at('supportTitle', LOCALE)} subtitle={at('supportLead', LOCALE)} actions={<div className="flex flex-wrap gap-2">{telegram}{newButton}</div>} />
      <ReviewBanner account={account} />
      {error && <Callout tone="bad">{at('ticketsError', LOCALE)}</Callout>}
      {!data && !error && <Section><Panel><div className="flex flex-col gap-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-md bg-subtle" />)}</div></Panel></Section>}
      {data && (data.length === 0 ? (
        <Section><Panel><EmptyState title={at('ticketsEmpty', LOCALE)} action={newButton || undefined} /></Panel></Section>
      ) : (
        <Section><Table minWidth={560}>
          <thead>
            <Tr>
              <Th>{at('colTicketNo', LOCALE)}</Th>
              <Th>{at('colSubject', LOCALE)}</Th>
              <Th>{at('colTicketService', LOCALE)}</Th>
              <Th>{at('colTicketStatus', LOCALE)}</Th>
              <Th>{at('colUpdated', LOCALE)}</Th>
            </Tr>
          </thead>
          <tbody>
            {data.map((t) => (
              <Tr key={t.id}>
                <Td><Link href={`/support/${t.number}`} className="font-semibold text-brand hover:underline">№{t.number}</Link></Td>
                <Td className="max-w-80 break-words"><Link href={`/support/${t.number}`} className="hover:underline">{t.subject}</Link></Td>
                <Td>{t.service?.name ?? '—'}</Td>
                <Td><StatusPill kind="ticket" status={t.status} locale={LOCALE} /></Td>
                <Td>{tjDate(t.updatedAt)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      ))}
      <NewTicket open={open} onOpenChange={(o) => { setOpen(o); if (!o && sp.get('new')) router.replace('/support'); }}
        subject={sp.get('subject') ?? ''} onCreated={(n) => router.push(`/support/${n}`)} />
    </PageBody>
  );
}

/** Тема, услуга («Без услуги» + услуги аккаунта), текст и до 5 файлов. Ошибки полей — у полей, ошибки файлов — у списка. */
function NewTicket({ open, onOpenChange, subject: initial, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; subject: string; onCreated: (n: number) => void }) {
  const [subject, setSubject] = useState(initial);
  const [serviceId, setServiceId] = useState('');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: services } = useLoad(loadServices, []);
  useEffect(() => { if (open) setSubject((s) => s || initial); }, [open, initial]);
  const ids = readyAttachmentIds(files);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ids) return;
    setBusy(true); setError(''); setFields({});
    try {
      const r = await ayon('POST /v1/tickets', { body: { subject, text, serviceId: serviceId || null, attachmentIds: ids } });
      onCreated(r.number);
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={at('ticketNew', LOCALE)}>
      <form onSubmit={submit} className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('fieldSubject', LOCALE)} error={fields.subject}><Input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label={at('fieldTicketService', LOCALE)} error={fields.serviceId}>
          <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">{at('ticketNoService', LOCALE)}</option>
            {services?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label={at('fieldMessage', LOCALE)} error={fields.text}><Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="flex flex-col gap-1">
          <AttachmentPicker files={files} onChange={setFiles} onUpload={uploadFile} />
          {fields.attachmentIds && <p role="alert" className="text-sm text-bad-ink">{fields.attachmentIds}</p>}
        </div>
        <Button type="submit" loading={busy} disabled={!ids}>{at('ticketCreate', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
