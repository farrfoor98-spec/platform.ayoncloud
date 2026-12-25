'use client';
/**
 * «Уведомления» (артборд F-Admin, по образцу «Платежи»; change add-notifications, spec notifications → Admin retries failed notifications).
 * Неотправленные письма и сообщения после всех повторов: событие, клиент, когда, попыток, причина и «Отправить снова».
 * Только администратор. Текста писем и адресов здесь нет.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Callout, EmptyState, PageBody, PageHeader, Panel, Section, Table, Td, Th, Tr } from '@ayon/ui';
import { at, outboxEventKindLabel } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { tjDate } from '../../_lib/billing';

const load = () => ayon('GET /v1/admin/notifications/failed', {});
type Item = Awaited<ReturnType<typeof load>>['items'][number];

const tjTime = (iso: string) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dushanbe' }).format(new Date(iso));

export default function NotificationsPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reload = useCallback(() => load().then((r) => { setItems(r.items); setError(''); }, () => setError(at('notificationsLoadError', LOCALE))), []);
  useEffect(() => { void reload(); }, [reload]);

  return (
    <PageBody>
      <PageHeader title={at('notificationsTitle', LOCALE)} subtitle={at('notificationsLead', LOCALE)} />
      {notice && <Callout tone="ok">{notice}</Callout>}
      {error && <Callout tone="bad">{error}</Callout>}
      {items === null && !error && <ListSkeleton />}
      {items && items.length === 0 && <Section><Panel><EmptyState title={at('notificationsEmpty', LOCALE)} /></Panel></Section>}
      {items && items.length > 0 && (
        <Section><Table minWidth={960}>
          <thead>
            <Tr>
              <Th>{at('colEvent', LOCALE)}</Th>
              <Th>{at('colClient', LOCALE)}</Th>
              <Th>{at('colWhen', LOCALE)}</Th>
              <Th>{at('colAttempts', LOCALE)}</Th>
              <Th>{at('colReason', LOCALE)}</Th>
              <Th />
            </Tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <Tr key={i.eventId}>
                <Td className="font-semibold">{outboxEventKindLabel[i.kind][LOCALE]}<span className="block text-sm font-normal text-muted">{i.kind}</span></Td>
                <Td>{i.accountName ?? '—'}</Td>
                <Td>{tjTime(i.deadAt)}<span className="block text-sm text-muted">{tjDate(i.deadAt)}</span></Td>
                <Td>{i.attempts}</Td>
                <Td className="max-w-[360px] break-words text-sm">{i.error ?? '—'}</Td>
                <Td className="text-right">
                  <RetryButton eventId={i.eventId} onDone={() => { setNotice(at('retryQueued', LOCALE)); void reload(); }} onError={(m) => { setError(m); void reload(); }} />
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
    </PageBody>
  );
}

function RetryButton({ eventId, onDone, onError }: { eventId: string; onDone: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function retry() {
    setBusy(true);
    try {
      await ayon('POST /v1/admin/notifications/:eventId/retry', { params: { eventId } });
      onDone();
    } catch (e) {
      onError(formError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="secondary" size="sm" onClick={retry} loading={busy}>{at('retrySend', LOCALE)}</Button>;
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-subtle" />)}
    </div>
  );
}
