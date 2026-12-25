'use client';
/**
 * Обращение для сотрудника (change add-support-tickets, spec support → Internal notes, Assignment): вся переписка с заметками
 * (warn-soft, «Заметка»), ответ клиенту или заметка, назначение инженера, «Решено» / «Вернуть в работу».
 * После каждого действия данные перезагружаются — видно, если обращение уже закрыл другой сотрудник.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AttachmentPicker, Breadcrumbs, Button, Callout, DataRow, EmptyState, Field, PageBody, PageHeader, Panel, Section, SegmentedControl, Select, StatusPill, Textarea, TicketFeed, buttonClasses, readyAttachmentIds, type PickedFile,
} from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../../_lib/api';
import { authorLabel, loadAssignees, loadTicket, openFile, uploadFile, type StaffTicket } from '../../../_lib/support';

export default function StaffTicketPage() {
  const { number: raw } = useParams<{ number: string }>();
  const number = Number(raw);
  const [ticket, setTicket] = useState<StaffTicket | null>(null);
  const [assignees, setAssignees] = useState<Awaited<ReturnType<typeof loadAssignees>>>([]);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setTicket(await loadTicket(number)); setError(null); } catch (e) { setError(formError(e)); }
  }, [number]);
  useEffect(() => { void load(); void loadAssignees().then(setAssignees, () => undefined); }, [load]);

  async function patch(body: { status?: 'resolved' | 'in_progress'; assigneeId?: string | null }) {
    setBusy(true);
    try { await ayon('PATCH /v1/admin/tickets/:number', { params: { number }, body }); } catch (e) { setError(formError(e)); }
    finally { setBusy(false); await load(); }
  }

  const crumbs = (label: string) => <Breadcrumbs locale={LOCALE} items={[{ label: at('ticketsTitle', LOCALE), href: '/tickets' }, { label }]} />;
  if (error?.status === 404) {
    return (
      <PageBody>
        {crumbs(at('ticketNotFound', LOCALE))}
        <Panel><EmptyState title={at('ticketNotFound', LOCALE)} action={<Link href="/tickets" className={buttonClasses({ size: 'sm' })}>{at('allTickets', LOCALE)}</Link>} /></Panel>
      </PageBody>
    );
  }
  if (!ticket) return error ? <PageBody><Callout tone="bad">{error.message}</Callout></PageBody> : null;

  const resolved = ticket.status === 'resolved';
  return (
    <PageBody>
      {crumbs(at('ticketNo', LOCALE, { n: String(ticket.number) }))}
      <PageHeader
        title={<span className="break-words">{ticket.subject}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-2">{at('ticketNo', LOCALE, { n: String(ticket.number) })} · {ticket.account.name}<StatusPill kind="ticket" status={ticket.status} locale={LOCALE} /></span>}
        actions={resolved
          ? <Button variant="secondary" loading={busy} onClick={() => void patch({ status: 'in_progress' })}>{at('ticketReopen', LOCALE)}</Button>
          : <Button loading={busy} onClick={() => void patch({ status: 'resolved' })}>{at('ticketResolve', LOCALE)}</Button>}
      />
      {error && <Callout tone="bad">{error.message}</Callout>}
      <Section><Panel>
        <div className="flex flex-col gap-3">
          <DataRow label={at('colTicketService', LOCALE)}>{ticket.service?.name ?? at('ticketNoService', LOCALE)}</DataRow>
          <Field label={at('colAssignee', LOCALE)}>
            <Select value={ticket.assignee?.id ?? ''} disabled={busy} onChange={(e) => void patch({ assigneeId: e.target.value || null })}>
              <option value="">{at('notAssigned', LOCALE)}</option>
              {assignees.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
            </Select>
          </Field>
        </div>
      </Panel></Section>
      <Section><Panel><TicketFeed
        onOpenFile={(id) => { void openFile(id).catch((e) => setError(formError(e))); }}
        messages={ticket.messages.map((m) => ({
          id: m.id, body: m.body, createdAt: m.createdAt, attachments: m.attachments, internal: m.internal,
          author: authorLabel(m.author), side: m.author.role === 'client' ? 'client' : 'staff',
        }))}
      /></Panel></Section>
      <Reply number={ticket.number} onSent={load} />
    </PageBody>
  );
}

function Reply({ number, onSent }: { number: number; onSent: () => Promise<void> }) {
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = readyAttachmentIds(files);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ids) return;
    setBusy(true); setNotice(null); setFields({});
    try {
      await ayon('POST /v1/admin/tickets/:number/messages', { params: { number }, body: { text, internal: mode === 'note', attachmentIds: ids } });
      setText(''); setFiles([]);
      setNotice({ tone: 'ok', text: at(mode === 'note' ? 'ticketNoteSaved' : 'ticketReplySent', LOCALE) });
      await onSent();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setNotice({ tone: 'bad', text: f.message });
    } finally { setBusy(false); }
  }
  return (
    <Section><Panel className={mode === 'note' ? 'bg-warn-soft' : undefined}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <SegmentedControl label={at('modeReply', LOCALE)} value={mode} onValueChange={(v) => setMode(v as 'reply' | 'note')}
          items={[{ value: 'reply', label: at('modeReply', LOCALE) }, { value: 'note', label: at('modeNote', LOCALE) }]} />
        {notice && <Callout tone={notice.tone}>{notice.text}</Callout>}
        <Field label={at(mode === 'note' ? 'modeNote' : 'modeReply', LOCALE)} error={fields.text}><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="flex flex-col gap-1">
          <AttachmentPicker files={files} onChange={setFiles} onUpload={uploadFile} />
          {fields.attachmentIds && <p role="alert" className="text-sm text-bad-ink">{fields.attachmentIds}</p>}
        </div>
        <div><Button type="submit" loading={busy} disabled={!ids}>{at('ticketSend', LOCALE)}</Button></div>
      </form>
    </Panel></Section>
  );
}
