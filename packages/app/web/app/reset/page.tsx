'use client';
/** «Восстановление пароля»: SMS-код на номер аккаунта → новый пароль. Все сессии закрываются, 2FA остаётся. */
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Button, Callout, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { AuthFrame } from '../_lib/auth-frame';
import { PhoneStep } from '../_lib/phone-step';
import { LOCALE, ayon, formError } from '../_lib/api';

export default function ResetPage() {
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(null);
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!verified) return;
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/auth/password/reset', { body: { resetToken: verified.token, phone: verified.phone, newPassword: password } });
      setDone(true);
    } catch (err) {
      const f = formError(err);
      if (f.code === 'reset_expired') setVerified(null);
      setError(f.fields.newPassword ?? f.message);
    } finally { setBusy(false); }
  }

  const back = <Link href="/login" className="font-medium text-brand underline underline-offset-4">{at('back', LOCALE)}</Link>;
  return (
    <AuthFrame title={at('resetTitle', LOCALE)} aside={at('resetLead', LOCALE)}>
      {done ? (
        <>
          <Callout tone="ok">{at('passwordChanged', LOCALE)}</Callout>
          <Link href="/login" className="font-medium text-brand underline underline-offset-4">{at('signIn', LOCALE)}</Link>
        </>
      ) : !verified ? (
        <>
          {error && <Callout tone="bad">{error}</Callout>}
          <PhoneStep purpose="reset" onVerified={(x) => { setVerified(x); setError(''); }} />
          {back}
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {error && <Callout tone="bad">{error}</Callout>}
          <Field label={at('newPassword', LOCALE)} hint={at('passwordHint', LOCALE)}>
            <Input type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" full size="lg" loading={busy} disabled={!password}>{at('savePassword', LOCALE)}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
