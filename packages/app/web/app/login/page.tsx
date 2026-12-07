'use client';
/** «Вход в кабинет» (F-Login, без кнопки Telegram) и шаг «Код из приложения» при включённой 2FA. */
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Callout, Checkbox, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { AuthFrame } from '../_lib/auth-frame';
import { LOCALE, ayon, formError } from '../_lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mfaToken) {
        await ayon('POST /v1/auth/login/totp', { body: { mfaToken, code: code.trim() } });
        router.replace('/');
        return;
      }
      const r = await ayon('POST /v1/auth/login', { body: { login, password, remember } });
      if (r.status === 'totp') setMfaToken(r.mfaToken);
      else router.replace('/');
    } catch (err) {
      const f = formError(err);
      // Шаг кода живёт 5 минут; истёк — начинаем вход заново.
      if (mfaToken && f.code === 'unauthenticated') { setMfaToken(null); setCode(''); }
      setError(f.message);
    } finally {
      setBusy(false);
    }
  }

  if (mfaToken) {
    return (
      <AuthFrame title={at('totpTitle', LOCALE)} aside={at('totpLead', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {error && <Callout tone="bad">{error}</Callout>}
          <Field label={at('totpCode', LOCALE)}>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Button type="submit" full loading={busy} disabled={code.length !== 6}>{at('confirm', LOCALE)}</Button>
          <Button type="button" variant="ghost" onClick={() => { setMfaToken(null); setCode(''); setError(''); }}>{at('back', LOCALE)}</Button>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title={at('loginTitle', LOCALE)}
      aside={<>{at('noAccount', LOCALE)} <Link href="/register" className="font-medium text-brand">{at('register', LOCALE)}</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('loginField', LOCALE)}>
          <Input autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} />
        </Field>
        <Field label={at('password', LOCALE)}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <Checkbox label={at('rememberDevice', LOCALE)} checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <Link href="/reset" className="text-base font-medium text-brand">{at('forgotPassword', LOCALE)}</Link>
        </div>
        <Button type="submit" full size="lg" loading={busy} disabled={!login || !password}>{busy ? at('signingIn', LOCALE) : at('signIn', LOCALE)}</Button>
      </form>
    </AuthFrame>
  );
}
