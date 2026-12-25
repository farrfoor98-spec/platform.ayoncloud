'use client';
/**
 * «Создайте аккаунт» (F-Register): 1 — телефон и SMS-код; 2 — частное лицо (паспорт) или компания (реквизиты),
 * фото паспорта или шаҳодатнома, email, пароль, оферта; 3 — «Двухфакторная защита» (можно пропустить).
 */
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Callout, Checkbox, Field, Input, SegmentedControl } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { AuthFrame } from '../_lib/auth-frame';
import { PhoneStep } from '../_lib/phone-step';
import { DocumentFields, documentIds, documentsUploading, type FormDocuments } from '../_lib/documents';
import { TwoFactorSetup } from '../_lib/two-factor';
import { LOCALE, ayon, formError } from '../_lib/api';

type Kind = 'person' | 'company';
const EMPTY = { fullName: '', email: '', password: '', passportNumber: '', issuedAt: '', birthDate: '', name: '', taxId: '', legalAddress: '' };

export default function RegisterPage() {
  const router = useRouter();
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(null);
  const [done, setDone] = useState(false);
  const [kind, setKind] = useState<Kind>('person');
  const [v, setV] = useState(EMPTY);
  const [docs, setDocs] = useState<FormDocuments>({});
  const [terms, setTerms] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const input = (k: keyof typeof EMPTY, props: Record<string, unknown> = {}) => (
    <Input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...props} />
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!verified) return;
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/auth/register', {
        body: {
          registrationToken: verified.token, phone: verified.phone, kind, fullName: v.fullName, email: v.email, password: v.password, acceptTerms: terms, locale: LOCALE, documents: documentIds(docs),
          ...(kind === 'person'
            ? { person: { passportNumber: v.passportNumber, issuedAt: v.issuedAt, birthDate: v.birthDate } }
            : { company: { name: v.name, taxId: v.taxId, legalAddress: v.legalAddress } }),
        },
      });
      setDone(true);
    } catch (err) {
      const f = formError(err);
      // Токен регистрации истёк (30 минут) — подтверждаем номер заново, введённые данные остаются.
      if (f.code === 'registration_expired') setVerified(null);
      setFields(f.fields);
      setError(Object.keys(f.fields).length ? '' : f.message);
    } finally { setBusy(false); }
  }

  if (done) {
    return (
      <AuthFrame title={at('twoFactorTitle', LOCALE)} aside={at('twoFactorLead', LOCALE)} sideTitle={at('registerSide', LOCALE)}>
        <TwoFactorSetup onDone={() => router.replace('/')} secondary={<Button type="button" variant="secondary" onClick={() => router.replace('/')}>{at('skip', LOCALE)}</Button>} />
      </AuthFrame>
    );
  }

  const aside = <>{at('haveAccount', LOCALE)} <Link href="/login" className="font-semibold text-brand">{at('signIn', LOCALE)}</Link></>;
  if (!verified) {
    return (
      <AuthFrame title={at('registerTitle', LOCALE)} aside={aside} sideTitle={at('registerSide', LOCALE)}>
        {error && <Callout tone="bad">{error}</Callout>}
        <PhoneStep purpose="register" onVerified={(x) => { setVerified(x); setError(''); }} />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={at('registerTitle', LOCALE)} aside={aside} sideTitle={at('registerSide', LOCALE)}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <SegmentedControl label={at('accountType', LOCALE)} value={kind} onValueChange={(x) => setKind(x as Kind)}
          items={[{ value: 'person', label: at('privatePerson', LOCALE) }, { value: 'company', label: at('company', LOCALE) }]} />
        <Field label={at(kind === 'person' ? 'fullName' : 'contactName', LOCALE)} error={fields.fullName}>{input('fullName', { autoComplete: 'name' })}</Field>
        <Field label={at('email', LOCALE)} error={fields.email}>{input('email', { type: 'email', autoComplete: 'email' })}</Field>
        <Field label={at('phone', LOCALE)}><Input value={verified.phone} readOnly /></Field>
        {kind === 'person' ? (
          <>
            <Field label={at('passportNumber', LOCALE)} hint={at('passportNumberHint', LOCALE)} error={fields['person.passportNumber']}>{input('passportNumber')}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={at('passportIssuedAt', LOCALE)} error={fields['person.issuedAt']}>{input('issuedAt', { type: 'date' })}</Field>
              <Field label={at('birthDate', LOCALE)} error={fields['person.birthDate']}>{input('birthDate', { type: 'date', autoComplete: 'bday' })}</Field>
            </div>
          </>
        ) : (
          <>
            <Field label={at('companyName', LOCALE)} error={fields['company.name']}>{input('name', { autoComplete: 'organization' })}</Field>
            <Field label={at('taxId', LOCALE)} error={fields['company.taxId']}>{input('taxId', { inputMode: 'numeric' })}</Field>
            <Field label={at('legalAddress', LOCALE)} error={fields['company.legalAddress']}>{input('legalAddress')}</Field>
          </>
        )}
        <DocumentFields kind={kind} value={docs} onChange={setDocs} errors={fields} onPicked={(k) => setFields(({ [k]: _, ...rest }) => rest)}
          registration={verified} onExpired={(message) => { setVerified(null); setError(message); }} />
        <Field label={at('password', LOCALE)} hint={at('passwordHint', LOCALE)} error={fields.password}>{input('password', { type: 'password', autoComplete: 'new-password' })}</Field>
        <div className="flex flex-col gap-1">
          <Checkbox label={at('acceptTerms', LOCALE)} checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          {fields.acceptTerms && <p className="text-sm font-medium text-bad-ink">{fields.acceptTerms}</p>}
        </div>
        <Button type="submit" full size="lg" loading={busy} disabled={documentsUploading(docs)}>{busy ? at('creating', LOCALE) : at('createAccount', LOCALE)}</Button>
      </form>
    </AuthFrame>
  );
}
