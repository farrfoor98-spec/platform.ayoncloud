'use client';
/** «Сотрудники» — только администратор: создать, сменить роль, сбросить пароль и 2FA, заблокировать. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Callout, Dialog, EmptyState, Field, Input, PageBody, PageHeader, Panel, Section, Select, Table, Td, Th, Tr } from '@ayon/ui';
import { at, authError, staffRoleLabel } from '@ayon/dictionary';
import type { StaffRole } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';
import { ResetTotp } from '../../_lib/two-factor';

type Staff = Awaited<ReturnType<typeof loadStaff>>[number];
const loadStaff = () => ayon('GET /v1/admin/staff', {});
const ROLES: StaffRole[] = ['engineer', 'accountant', 'moderator', 'admin'];

export default function StaffPage() {
  const me = useMe();
  const [list, setList] = useState<Staff[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => loadStaff().then(setList, (e) => setError(formError(e).message)), []);
  useEffect(() => { void reload(); }, [reload]);

  /** Действие над строкой: ошибка (например, «последний администратор») — в общий Callout. */
  async function act(fn: () => Promise<unknown>) {
    setError('');
    try { await fn(); await reload(); } catch (e) { setError(formError(e).message); }
  }

  if (me.role !== 'admin') return <PageBody><Callout tone="bad">{authError('forbidden', LOCALE)}</Callout></PageBody>;
  return (
    <PageBody>
      <PageHeader title={at('staffTitle', LOCALE)} actions={<CreateStaff onDone={reload} />} />
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <Section><Panel><EmptyState title={at('staffEmpty', LOCALE)} /></Panel></Section>}
      {list && list.length > 0 && (
        <Section><Table minWidth={960}>
          <thead><Tr><Th>{at('fullName', LOCALE)}</Th><Th>{at('email', LOCALE)}</Th><Th>{at('role', LOCALE)}</Th><Th>{at('twoFactorTitle', LOCALE)}</Th><Th /></Tr></thead>
          <tbody>
            {list.map((s) => (
              <Tr key={s.id}>
                <Td>{s.fullName}</Td>
                <Td>{s.email}</Td>
                <Td>
                  <Select className="min-w-40" aria-label={at('role', LOCALE)} value={s.role} disabled={s.id === me.id}
                    onChange={(e) => act(() => ayon('POST /v1/admin/staff/:id/role', { params: { id: s.id }, body: { role: e.target.value as StaffRole } }))}>
                    {ROLES.map((r) => <option key={r} value={r}>{staffRoleLabel[r][LOCALE]}</option>)}
                  </Select>
                </Td>
                <Td><Badge tone={s.blocked ? 'bad' : s.totpEnabled ? 'ok' : 'warn'}>{at(s.blocked ? 'blocked' : s.totpEnabled ? 'enabled' : 'disabled', LOCALE)}</Badge></Td>
                <Td>
                  <div className="flex flex-wrap justify-end gap-2">
                    <ResetPassword id={s.id} onDone={reload} />
                    {s.totpEnabled && <ResetTotp userId={s.id} onDone={reload} />}
                    {s.id !== me.id && (s.blocked
                      ? <Button size="sm" variant="secondary" onClick={() => act(() => ayon('POST /v1/admin/users/:id/unblock', { params: { id: s.id } }))}>{at('unblock', LOCALE)}</Button>
                      : <Button size="sm" variant="danger" onClick={() => act(() => ayon('POST /v1/admin/users/:id/block', { params: { id: s.id } }))}>{at('block', LOCALE)}</Button>)}
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
    </PageBody>
  );
}

function CreateStaff({ onDone }: { onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ fullName: '', email: '', role: 'engineer' as StaffRole, tempPassword: '' });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/admin/staff', { body: v });
      setOpen(false); setV({ fullName: '', email: '', role: 'engineer', tempPassword: '' });
      await onDone();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('addStaff', LOCALE)} trigger={<Button>{at('addStaff', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('fullName', LOCALE)} error={fields.fullName}><Input value={v.fullName} onChange={(e) => setV({ ...v, fullName: e.target.value })} /></Field>
        <Field label={at('email', LOCALE)} error={fields.email}><Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label={at('role', LOCALE)}>
          <Select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as StaffRole })}>
            {ROLES.map((r) => <option key={r} value={r}>{staffRoleLabel[r][LOCALE]}</option>)}
          </Select>
        </Field>
        <Field label={at('tempPassword', LOCALE)} hint={at('passwordHint', LOCALE)} error={fields.tempPassword}>
          <Input type="text" autoComplete="off" value={v.tempPassword} onChange={(e) => setV({ ...v, tempPassword: e.target.value })} />
        </Field>
        <Button type="submit" loading={busy}>{at('save', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}

/** Временный пароль: сотрудник или клиент сменит его при следующем входе; все его сессии закрываются. */
function ResetPassword({ id, onDone }: { id: string; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/admin/users/:id/reset-password', { params: { id }, body: { tempPassword: temp } });
      setOpen(false); setTemp('');
      await onDone();
    } catch (err) { const f = formError(err); setError(f.fields.tempPassword ?? f.message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('resetPassword', LOCALE)} trigger={<Button size="sm" variant="ghost">{at('resetPassword', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('tempPassword', LOCALE)} hint={at('passwordHint', LOCALE)}>
          <Input type="text" autoComplete="off" value={temp} onChange={(e) => setTemp(e.target.value)} />
        </Field>
        <Button type="submit" loading={busy} disabled={!temp}>{at('save', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
