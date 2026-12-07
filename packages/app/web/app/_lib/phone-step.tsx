'use client';
/** Подтверждение номера SMS-кодом (регистрация и восстановление пароля): номер → код, повтор через 3 минуты. */
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from './api';

const RESEND_SECONDS = 180;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function PhoneStep({ purpose, onVerified }: { purpose: 'register' | 'reset'; onVerified: (v: { phone: string; token: string }) => void }) {
  const [phone, setPhone] = useState('+992 ');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function request() {
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/auth/otp/request', { body: { phone, purpose, locale: LOCALE } });
      setSent(true); setWait(RESEND_SECONDS); setCode('');
    } catch (e) {
      const f = formError(e);
      if (f.retryAfter) { setSent(true); setWait(f.retryAfter); }
      setError(f.fields.phone ?? f.message);
    } finally { setBusy(false); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!sent) return request();
    setBusy(true); setError('');
    try {
      const { token } = await ayon('POST /v1/auth/otp/verify', { body: { phone, purpose, code } });
      onVerified({ phone, token });
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={verify} className="flex flex-col gap-4" noValidate>
      {error && <Callout tone="bad">{error}</Callout>}
      <Field label={at('phone', LOCALE)}>
        <Input type="tel" autoComplete="tel" inputMode="tel" autoFocus readOnly={sent} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      {sent && (
        <>
          <Field label={at('smsCode', LOCALE)} hint={process.env.NODE_ENV !== 'production' ? at('devCodeHint', LOCALE) : at('codeSentTo', LOCALE, { phone })}>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 text-base">
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSent(false); setWait(0); setError(''); }}>{at('changeNumber', LOCALE)}</Button>
            {wait > 0
              ? <span className="text-muted">{at('resend', LOCALE)} · {mmss(wait)}</span>
              : <Button type="button" variant="ghost" size="sm" loading={busy} onClick={request}>{at('resend', LOCALE)}</Button>}
          </div>
        </>
      )}
      <Button type="submit" full size="lg" loading={busy} disabled={sent && code.length !== 6}>
        {sent ? at('confirm', LOCALE) : busy ? at('sending', LOCALE) : at('getCode', LOCALE)}
      </Button>
    </form>
  );
}
