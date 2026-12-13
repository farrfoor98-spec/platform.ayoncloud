'use client';
/**
 * Подтверждение новой почты по ссылке из письма (spec account-profile → Email change confirmation).
 * Открывается без входа; токен из адреса уходит в API один раз (ref — от двойного эффекта в режиме разработки).
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Callout, buttonClasses } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { AuthFrame } from '../../../_lib/auth-frame';
import { LOCALE, ayon, formError } from '../../../_lib/api';

function Confirm() {
  const token = useSearchParams().get('token') ?? '';
  const sent = useRef(false);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (!token) { setState({ ok: false, text: authError('email_change_expired', LOCALE) }); return; }
    ayon('POST /v1/profile/email/confirm', { body: { token } }).then(
      () => setState({ ok: true, text: at('emailConfirmed', LOCALE) }),
      (e) => setState({ ok: false, text: formError(e).message }),
    );
  }, [token]);
  if (!state) return <p className="text-base text-muted">{at('emailConfirming', LOCALE)}</p>;
  return (
    <div className="flex flex-col gap-4">
      <Callout tone={state.ok ? 'ok' : 'bad'}>{state.text}</Callout>
      <Link href="/" className={buttonClasses({})}>{at('toCabinet', LOCALE)}</Link>
    </div>
  );
}

export default function EmailConfirmPage() {
  return (
    <AuthFrame title={at('emailConfirmTitle', LOCALE)}>
      <Suspense><Confirm /></Suspense>
    </AuthFrame>
  );
}
