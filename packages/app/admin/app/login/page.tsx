'use client';
/**
 * Вход сотрудника: email + пароль → (временный пароль) «Задайте новый пароль» → (нет 2FA) «Подключите приложение-аутентификатор»
 * → «Код из приложения». Без кода из приложения в админку не попасть.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Callout, CodeLine, Field, Input, LocaleProvider, Logo } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import logo from '../_assets/ayon-cloud.png';
import { LOCALE, ayon, formError } from '../_lib/api';
import { QrCode } from '../_lib/qr';
import { BackupCodesList } from '../_lib/two-factor';

type Step = { next: 'login' } | { next: 'change_password' | 'enroll' | 'totp'; mfaToken: string };

function Frame({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <LocaleProvider locale={LOCALE}>
      <main className="flex min-h-dvh items-center justify-center bg-subtle px-4 py-10">
        <div className="flex w-full max-w-md flex-col gap-6 rounded-xl border border-line bg-surface p-6 sm:p-8">
          <Logo src={logo.src} label={at('brand', LOCALE)} size="lg" badge={at('adminBadge', LOCALE)} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-title font-semibold tracking-tight text-ink">{title}</h1>
            {lead && <p className="text-base text-muted">{lead}</p>}
          </div>
          {children}
        </div>
      </main>
    </LocaleProvider>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ next: 'login' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [setup, setSetup] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function go(next: { next: 'change_password' | 'enroll' | 'totp'; mfaToken: string }) {
    setStep(next); setCode(''); setBackup(false);
    if (next.next === 'enroll') setSetup(await ayon('POST /v1/admin/auth/totp/enroll', { body: { mfaToken: next.mfaToken } }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (step.next === 'login') await go(await ayon('POST /v1/admin/auth/login', { body: { email, password } }));
      else if (step.next === 'change_password') await go(await ayon('POST /v1/admin/auth/password', { body: { mfaToken: step.mfaToken, newPassword } }));
      else {
        const r = await ayon('POST /v1/admin/auth/totp', { body: { mfaToken: step.mfaToken, code } });
        // Первое подключение приложения — сначала резервные коды, они показываются один раз (change add-2fa).
        if (r.backupCodes) setBackupCodes(r.backupCodes); else router.replace('/clients');
      }
    } catch (err) {
      const f = formError(err);
      // Шаг входа живёт 5 минут; истёк — начинаем с email и пароля.
      if (f.code === 'challenge_expired' || f.code === 'unauthenticated') { setStep({ next: 'login' }); setSetup(null); setBackup(false); }
      setError(f.fields.newPassword ?? f.message);
    } finally { setBusy(false); }
  }

  const codeField = backup ? (
    <Field label={at('backupCodeLabel', LOCALE)}>
      <Input autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={20} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
    </Field>
  ) : (
    <Field label={at('totpCode', LOCALE)}>
      <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
    </Field>
  );
  const codeReady = backup ? code.replace(/[\s-]/g, '').length === 10 : code.length === 6;

  if (backupCodes) {
    return (
      <Frame title={at('backupCodesTitle', LOCALE)}>
        <BackupCodesList codes={backupCodes} onSaved={() => router.replace('/clients')} />
      </Frame>
    );
  }
  const err = error && <Callout tone="bad">{error}</Callout>;

  if (step.next === 'change_password') {
    return (
      <Frame title={at('setNewPasswordTitle', LOCALE)} lead={at('setNewPasswordLead', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {err}
          <Field label={at('newPassword', LOCALE)} hint={at('passwordHint', LOCALE)}>
            <Input type="password" autoComplete="new-password" autoFocus value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <Button type="submit" full loading={busy} disabled={!newPassword}>{at('savePassword', LOCALE)}</Button>
        </form>
      </Frame>
    );
  }
  if (step.next === 'enroll') {
    return (
      <Frame title={at('enrollTitle', LOCALE)} lead={at('twoFactorScan', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {err}
          {setup && (
            <div className="flex flex-col items-start gap-3">
              <QrCode value={setup.otpauthUrl} label={at('enrollTitle', LOCALE)} />
              <CodeLine code={setup.secret} />
            </div>
          )}
          {codeField}
          <Button type="submit" full loading={busy} disabled={code.length !== 6}>{at('enable', LOCALE)}</Button>
        </form>
      </Frame>
    );
  }
  if (step.next === 'totp') {
    return (
      <Frame title={at('totpTitle', LOCALE)} lead={at('totpLead', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {err}
          {codeField}
          <Button type="submit" full loading={busy} disabled={!codeReady}>{at('confirm', LOCALE)}</Button>
          <Button type="button" variant="ghost" onClick={() => { setBackup(!backup); setCode(''); setError(''); }}>{at(backup ? 'useAppCode' : 'useBackupCode', LOCALE)}</Button>
          <Button type="button" variant="ghost" onClick={() => { setStep({ next: 'login' }); setError(''); setBackup(false); }}>{at('back', LOCALE)}</Button>
        </form>
      </Frame>
    );
  }
  return (
    <Frame title={at('adminLoginTitle', LOCALE)}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {err}
        <Field label={at('email', LOCALE)}>
          <Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={at('password', LOCALE)}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" full size="lg" loading={busy} disabled={!email || !password}>{busy ? at('signingIn', LOCALE) : at('signIn', LOCALE)}</Button>
      </form>
    </Frame>
  );
}
