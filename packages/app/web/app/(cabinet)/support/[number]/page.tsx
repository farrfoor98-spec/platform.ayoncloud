'use client';
/**
 * Обращение (change add-support-tickets, spec support → Conversation and statuses, Reopen and auto-close): переписка
 * без заметок сотрудников, ответ с файлами. Решено больше 14 дней назад — «Обращение закрыто. Создайте новое» с темой.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AttachmentPicker, Breadcrumbs, Button, Callout, EmptyState, Field, PageBody, PageHeader, Panel, Section, StatusPill, Textarea, TicketFeed,
  buttonClasses, readyAttachmentIds, type PickedFile,
} from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../../_lib/api';
import { useMe } from '../../../_lib/me';
import { authorLabel, loadTicket, openFile, uploadFile, type Ticket } from '../../../_lib/support';

export default function TicketPage() {
  const { number: raw } = useParams<{ number: string }>();
  const number = Number(raw);
  const { me } = useMe();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  const load = useCallback(async () => {
    try { setTicket(await loadTicket(number)); setError(null); } catch (e) { setError(formError(e)); }
  }, [number]);
  useEffect(() => { void load(); }, [load]);

  const crumbs = (label: string) => <Breadcrumbs locale={LOCALE} items={[{ label: at('supportTitle', LOCALE), href: '/support' }, { label }]} />;
  if (error?.status === 404 || (raw && !Number.isInteger(number))) {
    return (
      <PageBody>
        {crumbs(at('ticketNotFound', LOCALE))}
        <Panel><EmptyState title={at('ticketNotFound', LOCALE)} action={<Link href="/support" className={buttonClasses({ size: 'sm' })}>{at('allTickets', LOCALE)}</Link>} /></Panel>
      </PageBody>
    );
  }
  if (error) return <PageBody>{crumbs(at('ticketNo', LOCALE, { n: raw }))}<Callout tone="bad">{error.message}</Callout></PageBody>;
  if (!ticket) return null;

  const newHref = `/support?new=1&subject=${encodeURIComponent(ticket.subject)}`;
  return (
    <PageBody>
      {crumbs(at('ticketNo', LOCALE, { n: String(ticket.number) }))}
      <PageHeader
        title={<span className="break-words">{ticket.subject}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-2">{at('ticketNo', LOCALE, { n: String(ticket.number) })}{ticket.service && <>· {ticket.service.name}</>}<StatusPill kind="ticket" status={ticket.status} locale={LOCALE} /></span>}
      />
      <Section><Panel><TicketFeed
        onOpenFile={(id) => { void openFile(id).catch((e) => setError(formError(e))); }}
        messages={ticket.messages.map((m) => ({
          id: m.id, body: m.body, createdAt: m.createdAt, attachments: m.attachments,
          author: authorLabel(m.author, me.id), side: m.author.role === 'client' ? 'client' : 'staff',
        }))}
      /></Panel></Section>
      {ticket.canReply ? <Reply number={ticket.number} onSent={load} /> : (
        <Callout tone="info">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {at('ticketClosedNew', LOCALE)}
            <Link href={newHref} className={buttonClasses({ size: 'sm' })}>{at('ticketNew', LOCALE)}</Link>
          </span>
        </Callout>
      )}
    </PageBody>
  );
}

function Reply({ number, onSent }: { number: number; onSent: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = readyAttachmentIds(files);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ids) return;
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/tickets/:number/messages', { params: { number }, body: { text, attachmentIds: ids } });
      setText(''); setFiles([]);
      await onSent();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Section><Panel>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('ticketReplyLabel', LOCALE)} error={fields.text}><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="flex flex-col gap-1">
          <AttachmentPicker files={files} onChange={setFiles} onUpload={uploadFile} />
          {fields.attachmentIds && <p role="alert" className="text-sm text-bad-ink">{fields.attachmentIds}</p>}
        </div>
        <div><Button type="submit" loading={busy} disabled={!ids}>{at('ticketSend', LOCALE)}</Button></div>
      </form>
    </Panel></Section>
  );
}
