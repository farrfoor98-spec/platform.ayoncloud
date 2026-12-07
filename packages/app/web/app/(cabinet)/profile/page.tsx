'use client';
/**
 * «Профиль и компания» (F-Profile): статус проверки данных и их исправление после возврата модератором;
 * «Безопасность» — 2FA включить/выключить по коду, пароль — сменить.
 */
import { useState, type FormEvent } from 'react';
import { Badge, Button, Callout, DataRow, Dialog, Field, Input, PageBody, PageHeader, Section } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ago, ayon, formError } from '../../_lib/api';
import { TwoFactorSetup } from '../../_lib/two-factor';
import { useMe } from '../../_lib/me';
import { FixAccountForm, ReviewBadge, ReviewBanner } from '../../_lib/review';

export default function ProfilePage() {
  const { me, reload } = useMe();
  const account = me.accounts[0];
  return (
    <PageBody>
      <PageHeader title={at('profileTitle', LOCALE)} subtitle={at('profileLead', LOCALE)} />
      {account?.reviewStatus === 'returned' ? (
        <section id="account">
          <Section title={at('accountData', LOCALE)}>
            <ReviewBanner account={account} action={false} />
            <FixAccountForm onDone={reload} />
          </Section>
        </section>
      ) : (
        <Section title={at('personalData', LOCALE)}>
          {account && <DataRow label={at('reviewStatus', LOCALE)}><ReviewBadge account={account} /></DataRow>}
          <DataRow label={at('fullName', LOCALE)}>{me.fullName}</DataRow>
          <DataRow label={at('email', LOCALE)}>{me.email}</DataRow>
          <DataRow label={at('phone', LOCALE)}>{me.phone ?? '—'}</DataRow>
        </Section>
      )}
      <Section title={at('security', LOCALE)}>
        <DataRow label={at('twoFactorTitle', LOCALE)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-3">
              <Badge tone={me.totpEnabled ? 'ok' : 'mute'}>{at(me.totpEnabled ? 'enabled' : 'disabled', LOCALE)}</Badge>
              <span className="text-sm text-muted">{at('twoFactorRowHint', LOCALE)}</span>
            </span>
            {me.totpEnabled ? <DisableTotp onDone={reload} /> : <EnableTotp onDone={reload} />}
          </div>
        </DataRow>
        <DataRow label={at('password', LOCALE)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-body">{at('passwordChangedAgo', LOCALE, { ago: ago(me.passwordChangedAt) })}</span>
            <ChangePassword />
          </div>
        </DataRow>
      </Section>
    </PageBody>
  );
}

function EnableTotp({ onDone }: { onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('twoFactorTitle', LOCALE)} description={at('twoFactorRowHint', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('configure', LOCALE)}</Button>}>
      {open && <TwoFactorSetup onDone={async () => { setOpen(false); await onDone(); }} secondary={<Button type="button" variant="ghost" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>} />}
    </Dialog>
  );
}

function DisableTotp({ onDone }: { onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/auth/totp/disable', { body: { code } });
      setOpen(false); setCode('');
      await onDone();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('disable', LOCALE)} description={at('totpLead', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('disable', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('totpCode', LOCALE)}>
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Button type="submit" variant="danger" loading={busy} disabled={code.length !== 6}>{at('disable', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}

function ChangePassword() {
  const { reload } = useMe();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/auth/password/change', { body: { currentPassword: current, newPassword: next } });
      // Другие сессии закрыты; эта остаётся — обновляем «Изменён …».
      setOpen(false); setCurrent(''); setNext('');
      await reload();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('change', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('change', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('currentPassword', LOCALE)} error={fields.currentPassword}>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={at('newPassword', LOCALE)} hint={at('passwordHint', LOCALE)} error={fields.newPassword}>
          <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Button type="submit" loading={busy} disabled={!current || !next}>{at('savePassword', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
