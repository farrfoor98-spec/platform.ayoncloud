'use client';
/** Диалог «Сменить почту» (spec account-profile → Email change request): новый адрес и текущий пароль, ссылка уходит на новый адрес. */
import { useState, type FormEvent } from 'react';
import { Button, Callout, Dialog, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';

export function ChangeEmail({ onSent }: { onSent: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function toggle(o: boolean) {
    setOpen(o);
    if (o) { setSent(''); setNewEmail(''); setPassword(''); setFields({}); setError(''); }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/profile/email', { body: { newEmail, password } });
      setSent(newEmail.trim()); setPassword('');
      await onSent();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={toggle} title={at('changeEmail', LOCALE)} description={sent ? undefined : at('emailChangeLead', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('changeEmail', LOCALE)}</Button>}>
      {sent ? (
        <div className="flex flex-col gap-4">
          <Callout tone="ok">{at('emailLinkSent', LOCALE, { email: sent })}</Callout>
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{at('closeDialog', LOCALE)}</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {error && <Callout tone="bad">{error}</Callout>}
          <Field label={at('newEmail', LOCALE)} error={fields.newEmail}>
            <Input type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          </Field>
          <Field label={at('currentPassword', LOCALE)} error={fields.password}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" loading={busy} disabled={!newEmail || !password}>{at('changeEmail', LOCALE)}</Button>
        </form>
      )}
    </Dialog>
  );
}
