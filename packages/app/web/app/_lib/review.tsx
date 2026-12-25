'use client';
/**
 * Статус проверки данных аккаунта (spec account-moderation): плашка на «Обзоре» и форма исправления в «Профиль и компания».
 * Проверенный аккаунт плашки не показывает.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Callout, Field, Input } from '@ayon/ui';
import { accountReviewStatusLabel, at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from './api';
import type { Me } from './me';
import { DocumentFields, documentIds, documentsUploading, savedDocuments, type FormDocuments } from './documents';

type Account = Me['accounts'][number];
const loadProfile = () => ayon('GET /v1/accounts/current/profile', {});
type Profile = Awaited<ReturnType<typeof loadProfile>>;

export function ReviewBadge({ account }: { account: Account }) {
  const tone = account.reviewStatus === 'approved' ? 'ok' : account.reviewStatus === 'returned' ? 'warn' : 'work';
  return <Badge tone={tone}>{accountReviewStatusLabel[account.reviewStatus][LOCALE]}</Badge>;
}

/** action=false — без кнопки «Исправить данные» (на странице, где форма уже открыта). */
export function ReviewBanner({ account, action = true }: { account: Account | undefined; action?: boolean }) {
  const router = useRouter();
  if (!account || account.reviewStatus === 'approved') return null;
  if (account.reviewStatus === 'pending') return <Callout tone="info">{at('reviewPendingBanner', LOCALE)}</Callout>;
  return (
    <Callout tone="warn" title={at('reviewReturnedBanner', LOCALE)}>
      <div className="flex flex-col items-start gap-3">
        <p><span className="font-semibold">{at('reviewReturnedLead', LOCALE)}</span> {account.reviewComment}</p>
        {action && <Button size="sm" onClick={() => router.push('/profile#account')}>{at('fixData', LOCALE)}</Button>}
      </div>
    </Callout>
  );
}

type Values = { fullName: string; passportNumber: string; issuedAt: string; birthDate: string; name: string; taxId: string; legalAddress: string };

/**
 * Форма исправления: те же поля, что на шаге 2 регистрации, без телефона и вида аккаунта.
 * Почта здесь не меняется — только через подтверждение нового адреса (emailAction — кнопка «Сменить почту»).
 */
export function FixAccountForm({ onDone, emailAction }: { onDone: () => Promise<void>; emailAction?: ReactNode }) {
  const [p, setP] = useState<Profile | null>(null);
  const [v, setV] = useState<Values | null>(null);
  const [docs, setDocs] = useState<FormDocuments>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null);

  useEffect(() => {
    loadProfile().then((r) => {
      setP(r);
      setDocs(savedDocuments(r.documents));
      setV({ fullName: r.fullName, ...{ passportNumber: '', issuedAt: '', birthDate: '' }, ...r.person, ...{ name: '', taxId: '', legalAddress: '' }, ...r.company });
    }, (e) => setError(formError(e).message));
  }, []);

  if (error && !v) return <Callout tone="bad">{error}</Callout>;
  if (!p || !v) return null;

  const input = (k: keyof Values, extra: Record<string, string> = {}) => <Input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} />;

  async function save(submit: boolean) {
    setBusy(submit ? 'submit' : 'save'); setError(''); setFields({}); setNotice('');
    try {
      await ayon('PUT /v1/accounts/current/profile', { body: {
        fullName: v!.fullName, documents: documentIds(docs),
        ...(p!.kind === 'person'
          ? { person: { passportNumber: v!.passportNumber, issuedAt: v!.issuedAt, birthDate: v!.birthDate } }
          : { company: { name: v!.name, taxId: v!.taxId, legalAddress: v!.legalAddress } }),
      } });
      if (submit) {
        await ayon('POST /v1/accounts/current/submit', {});
        await onDone();
      } else setNotice(at('saved', LOCALE));
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(null); }
  }

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void save(true); }} className="flex max-w-2xl flex-col gap-4" noValidate>
      {error && <Callout tone="bad">{error}</Callout>}
      {notice && <Callout tone="ok">{notice}</Callout>}
      <Field label={at(p.kind === 'person' ? 'fullName' : 'contactName', LOCALE)} error={fields.fullName}>{input('fullName', { autoComplete: 'name' })}</Field>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={at('email', LOCALE)} className="min-w-0 flex-1"><Input value={p.email} readOnly /></Field>
        {emailAction}
      </div>
      <Field label={at('phone', LOCALE)}><Input value={p.phone ?? ''} readOnly /></Field>
      {p.kind === 'person' ? (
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
      <DocumentFields kind={p.kind} ownerOf={p.id} value={docs} onChange={setDocs} errors={fields} onPicked={(k) => setFields(({ [k]: _, ...rest }) => rest)} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy === 'submit'} disabled={!!busy || documentsUploading(docs)}>{at('submitForReview', LOCALE)}</Button>
        <Button type="button" variant="secondary" loading={busy === 'save'} disabled={!!busy || documentsUploading(docs)} onClick={() => void save(false)}>{at('save', LOCALE)}</Button>
      </div>
    </form>
  );
}
