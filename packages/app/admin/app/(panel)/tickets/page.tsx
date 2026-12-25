'use client';
/**
 * «Обращения» (change add-support-tickets, spec support → Staff queue) по артборду F-AdminTickets: сначала «Новые»,
 * затем по времени ожидания; дольше 30 минут — красная метка. Список обновляется раз в минуту.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Callout, EmptyState, PageBody, PageHeader, Panel, Section, SegmentedControl, StatusPill, Table, Td, Th, Tr } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../_lib/api';
import { loadQueue, waitingText, type QueueStatus } from '../../_lib/support';

const FILTERS: { value: QueueStatus; key: 'filterOpen' | 'filterNew' | 'filterInProgress' | 'filterWaiting' | 'filterResolved' }[] = [
  { value: 'open', key: 'filterOpen' }, { value: 'new', key: 'filterNew' }, { value: 'in_progress', key: 'filterInProgress' },
  { value: 'waiting_client', key: 'filterWaiting' }, { value: 'resolved', key: 'filterResolved' },
];

export default function TicketsPage() {
  const [status, setStatus] = useState<QueueStatus>('open');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadQueue>> | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const load = useCallback(async () => {
    try { setRows(await loadQueue(status)); setError(false); setNow(Date.now()); } catch { setError(true); }
  }, [status]);
  useEffect(() => {
    setRows(null);
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <PageBody>
      <PageHeader title={at('ticketsTitle', LOCALE)} subtitle={at('ticketsLead', LOCALE)} />
      <Section>
      <div className="px-2 pb-3 pt-2"><SegmentedControl label={at('colTicketStatus', LOCALE)} value={status} onValueChange={(v) => setStatus(v as QueueStatus)}
        items={FILTERS.map((f) => ({ value: f.value, label: at(f.key, LOCALE) }))} /></div>
      {error && <Callout tone="bad">{at('ticketsError', LOCALE)}</Callout>}
      {rows && (rows.length === 0 ? <Panel><EmptyState title={at('ticketsQueueEmpty', LOCALE)} /></Panel> : (
        <Table minWidth={760}>
          <thead>
            <Tr>
              <Th>{at('colTicketNo', LOCALE)}</Th>
              <Th>{at('colSubject', LOCALE)}</Th>
              <Th>{at('colClient', LOCALE)}</Th>
              <Th>{at('colTicketStatus', LOCALE)}</Th>
              <Th>{at('colAssignee', LOCALE)}</Th>
              <Th>{at('colWaiting', LOCALE)}</Th>
            </Tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              // Больше 30 минут без ответа — красным (то же правило, что isWaitingTooLong в @ayon/domain).
              const late = !!t.waitingSince && now - new Date(t.waitingSince).getTime() > 30 * 60_000;
              return (
                <Tr key={t.id}>
                  <Td><Link href={`/tickets/${t.number}`} className="font-semibold text-brand hover:underline">№{t.number}</Link></Td>
                  <Td className="max-w-80 break-words"><Link href={`/tickets/${t.number}`} className="hover:underline">{t.subject}</Link></Td>
                  <Td>{t.account.name}</Td>
                  <Td><StatusPill kind="ticket" status={t.status} locale={LOCALE} /></Td>
                  <Td>{t.assignee?.fullName ?? <span className="text-muted">{at('notAssigned', LOCALE)}</span>}</Td>
                  <Td>{t.waitingSince ? (late ? <Badge tone="bad">{waitingText(t.waitingSince, now)}</Badge> : waitingText(t.waitingSince, now)) : '—'}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      ))}
      </Section>
    </PageBody>
  );
}
