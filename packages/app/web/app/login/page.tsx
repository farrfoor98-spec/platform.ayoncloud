'use client';
/**
 * «Вход в кабинет» (F-Login): пароль или код из Telegram (change add-2fa), затем шаг «Код» при включённой 2FA —
 * код из приложения или резервный код.
 */
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Callout, Checkbox, Field, Input } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { AuthFrame } from '../_lib/auth-frame';
import { LOCALE, ayon, formError } from '../_lib/api';

/** Ответы Telegram, которые показываются плашкой над формой, а не ошибкой поля. */
const TELEGRAM_TONE: Record<string, 'info' | 'bad'> = { telegram_not_linked: 'info', telegram_unavailable: 'bad' };
const RESEND_S = 60;

export default function LoginPage() {
  const router = useRouter();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<{ login?: boolean; password?: boolean }>({});
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function restart(msg?: { tone: 'info' | 'warn' | 'bad'; text: string }) {
    setMfaToken(null); setChallengeId(null); setCode(''); setBackup(false); setError(''); setNotice(msg ?? null);
  }

  function afterFirstFactor(r: { status: 'logged_in' } | { status: 'totp'; mfaToken: string }) {
    if (r.status === 'totp') { setChallengeId(null); setCode(''); setMfaToken(r.mfaToken); } else router.replace('/');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!mfaToken && !challengeId && (!login || !password)) { setMissing({ login: !login, password: !password }); return; }
    setBusy(true); setError(''); setNotice(null);
    try {
      if (mfaToken) {
        await ayon('POST /v1/auth/login/totp', { body: { mfaToken, code: code.trim() } });
        router.replace('/');
        return;
      }
      if (challengeId) {
        afterFirstFactor(await ayon('POST /v1/auth/telegram/verify', { body: { challengeId, code, remember } }));
        return;
      }
      afterFirstFactor(await ayon('POST /v1/auth/login', { body: { login, password, remember } }));
    } catch (err) {
      const f = formError(err);
      // Шаг «Код» живёт 5 минут; истёк — начинаем вход заново.
      if (f.code === 'challenge_expired') restart({ tone: 'warn', text: f.message });
      else if (f.code === 'telegram_code_attempts' || f.code === 'telegram_code_expired') { setCode(''); setError(f.message); }
      else setError(f.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestTelegram() {
    if (!login) { setMissing({ login: true }); return; }
    setBusy(true); setError(''); setNotice(null);
    try {
      const r = await ayon('POST /v1/auth/telegram/request', { body: { login } });
      setChallengeId(r.challengeId); setCode(''); setResendIn(RESEND_S);
    } catch (err) {
      const f = formError(err);
      const tone = TELEGRAM_TONE[f.code];
      if (tone) setNotice({ tone, text: f.message }); else setError(f.message);
    } finally {
      setBusy(false);
    }
  }

  if (mfaToken) {
    return (
      <AuthFrame title={at('totpTitle', LOCALE)} aside={at('totpLead', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {backup ? (
            <Field label={at('backupCodeLabel', LOCALE)} error={error || undefined}>
              <Input autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={20} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
          ) : (
            <Field label={at('totpCode', LOCALE)} error={error || undefined}>
              <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </Field>
          )}
          <Button type="submit" full loading={busy} disabled={backup ? code.replace(/[\s-]/g, '').length !== 10 : code.length !== 6}>{at('confirm', LOCALE)}</Button>
          <Button type="button" variant="ghost" onClick={() => { setBackup(!backup); setCode(''); setError(''); }}>{at(backup ? 'useAppCode' : 'useBackupCode', LOCALE)}</Button>
          <Button type="button" variant="ghost" onClick={() => restart()}>{at('back', LOCALE)}</Button>
        </form>
      </AuthFrame>
    );
  }

  if (challengeId) {
    return (
      <AuthFrame title={at('telegramCodeTitle', LOCALE)} aside={at('telegramCodeLead', LOCALE)}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field label={at('telegramCodeTitle', LOCALE)} error={error || undefined}>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Button type="submit" full loading={busy} disabled={code.length !== 6}>{at('confirm', LOCALE)}</Button>
          <Button type="button" variant="ghost" disabled={busy || resendIn > 0} onClick={requestTelegram}>
            {resendIn > 0 ? at('telegramResendIn', LOCALE, { s: String(resendIn) }) : at('telegramResend', LOCALE)}
          </Button>
          <Button type="button" variant="ghost" onClick={() => restart()}>{at('back', LOCALE)}</Button>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title={at('loginTitle', LOCALE)}
      aside={<>{at('noAccount', LOCALE)} <Link href="/register" className="font-semibold text-brand">{at('register', LOCALE)}</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {notice && <Callout tone={notice.tone}>{notice.text}</Callout>}
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('loginField', LOCALE)} error={missing.login && authError('field_required', LOCALE)}>
          <Input autoComplete="username" autoFocus placeholder={at('loginPlaceholder', LOCALE)} value={login} onChange={(e) => { setLogin(e.target.value); setMissing({ ...missing, login: false }); }} />
        </Field>
        <Field label={at('password', LOCALE)} error={missing.password && authError('field_required', LOCALE)}
          action={<Link href="/reset" className="font-medium text-brand">{at('forgotPassword', LOCALE)}</Link>}>
          <Input type="password" autoComplete="current-password" placeholder={at('passwordPlaceholder', LOCALE)} value={password} onChange={(e) => { setPassword(e.target.value); setMissing({ ...missing, password: false }); }} />
        </Field>
        <Checkbox label={at('rememberDevice', LOCALE)} checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <Button type="submit" full size="lg" loading={busy}>{busy ? at('signingIn', LOCALE) : at('signIn', LOCALE)}</Button>
        <div className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{at('or', LOCALE)}</div>
        <Button type="button" variant="secondary" full size="lg" disabled={busy} onClick={requestTelegram}>{at('telegramGetCode', LOCALE)}</Button>
      </form>
    </AuthFrame>
  );
}
