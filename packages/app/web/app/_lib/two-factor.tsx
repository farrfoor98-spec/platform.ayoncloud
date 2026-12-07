'use client';
/** Подключение приложения-аутентификатора: QR, ключ для ручного ввода, код подтверждения. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Callout, CodeLine, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from './api';
import { QrCode } from './qr';

export function TwoFactorSetup({ onDone, secondary }: { onDone: () => void; secondary?: ReactNode }) {
  const [setup, setSetup] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ayon('POST /v1/auth/totp/setup', {}).then(setSetup, (e) => setError(formError(e).message));
  }, []);

  async function confirm(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/auth/totp/confirm', { body: { code } });
      onDone();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
      <p className="text-base text-body">{at('twoFactorScan', LOCALE)}</p>
      {error && <Callout tone="bad">{error}</Callout>}
      {setup && (
        <div className="flex flex-col items-start gap-3">
          <QrCode value={setup.otpauthUrl} label={at('twoFactorTitle', LOCALE)} />
          <CodeLine code={setup.secret} />
        </div>
      )}
      <Field label={at('totpCode', LOCALE)}>
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy} disabled={!setup || code.length !== 6}>{at('enable', LOCALE)}</Button>
        {secondary}
      </div>
    </form>
  );
}
