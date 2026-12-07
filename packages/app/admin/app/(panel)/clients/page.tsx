'use client';
/**
 * «Клиенты» (F-AdminClients): поиск по телефону, email или имени; сброс 2FA («потерял телефон») и блокировка — администратору.
 * Паспорт видят администратор и модератор, показ пишется в аудит. Статус проверки — у каждого аккаунта.
 */
import { useState, type FormEvent } from 'react';
import { Badge, Button, Callout, DataRow, Dialog, EmptyState, Input, PageBody, PageHeader, Table, Td, Th, Tr } from '@ayon/ui';
import { accountReviewStatusLabel, at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';

const search = (q: string) => ayon('GET /v1/admin/clients', { query: { q } });
type Client = Awaited<ReturnType<typeof search>>[number];
const loadIdentity = (id: string) => ayon('GET /v1/admin/accounts/:id/identity', { params: { id } });

export default function ClientsPage() {
  const me = useMe();
  const isAdmin = me.role === 'admin';
  const seesPassport = isAdmin || me.role === 'moderator';
  const [q, setQ] = useState('');
  const [list, setList] = useState<Client[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true); setError('');
    try { setList(await search(q.trim())); } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>) {
    setError('');
    try { await fn(); await run(); } catch (err) { setError(formError(err).message); }
  }

  return (
    <PageBody>
      <PageHeader title={at('clientsTitle', LOCALE)} />
      <form onSubmit={run} className="flex max-w-xl gap-3" role="search">
        <Input aria-label={at('searchClients', LOCALE)} placeholder={at('searchClients', LOCALE)} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" loading={busy}>{at('search', LOCALE)}</Button>
      </form>
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <EmptyState title={at('clientsEmpty', LOCALE)} />}
      {list && list.length > 0 && (
        <Table minWidth={1040}>
          <thead><Tr><Th>{at('fullName', LOCALE)}</Th><Th>{at('phone', LOCALE)}</Th><Th>{at('email', LOCALE)}</Th><Th>{at('accountType', LOCALE)}</Th><Th>{at('twoFactorTitle', LOCALE)}</Th><Th /></Tr></thead>
          <tbody>
            {list.map((c) => (
              <Tr key={c.id}>
                <Td>{c.fullName}{c.blocked && <> <Badge tone="bad">{at('blocked', LOCALE)}</Badge></>}</Td>
                <Td>{c.phone ?? '—'}</Td>
                <Td>{c.email}</Td>
                <Td>{c.accounts.map((a) => <div key={a.id} className="flex flex-wrap items-center gap-2">{a.kind === 'company' ? `${a.name}${a.taxId ? ` · ${at('taxId', LOCALE)} ${a.taxId}` : ''}` : at('privatePerson', LOCALE)}<Badge tone={a.reviewStatus === 'approved' ? 'ok' : a.reviewStatus === 'returned' ? 'warn' : 'work'}>{accountReviewStatusLabel[a.reviewStatus][LOCALE]}</Badge></div>)}</Td>
                <Td><Badge tone={c.totpEnabled ? 'ok' : 'mute'}>{at(c.totpEnabled ? 'enabled' : 'disabled', LOCALE)}</Badge></Td>
                <Td>
                  <div className="flex flex-wrap justify-end gap-2">
                    {seesPassport && c.accounts.filter((a) => a.kind === 'person').map((a) => <Passport key={a.id} accountId={a.id} />)}
                  {isAdmin && (
                    <>
                      {c.totpEnabled && <Button size="sm" variant="ghost" onClick={() => act(() => ayon('POST /v1/admin/users/:id/reset-totp', { params: { id: c.id } }))}>{at('resetTotp', LOCALE)}</Button>}
                      {c.blocked
                        ? <Button size="sm" variant="secondary" onClick={() => act(() => ayon('POST /v1/admin/users/:id/unblock', { params: { id: c.id } }))}>{at('unblock', LOCALE)}</Button>
                        : <Button size="sm" variant="danger" onClick={() => act(() => ayon('POST /v1/admin/users/:id/block', { params: { id: c.id } }))}>{at('block', LOCALE)}</Button>}
                    </>
                  )}
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </PageBody>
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
          <DataRow label={at('passportIssuedBy', LOCALE)}>{doc.issuedBy}</DataRow>
          <DataRow label={at('passportIssuedAt', LOCALE)}>{doc.issuedAt}</DataRow>
          <DataRow label={at('birthDate', LOCALE)}>{doc.birthDate}</DataRow>
        </div>
      )}
    </Dialog>
  );
}
