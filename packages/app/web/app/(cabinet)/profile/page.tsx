'use client';
/**
 * «Профиль и компания» (F-Profile): личные данные и язык писем, смена почты по ссылке, данные компании и банковские реквизиты
 * выбранного аккаунта (change add-account-profile); исправление данных после возврата модератором;
 * «Безопасность» — 2FA, пароль, SSH-ключи.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Badge, Button, Callout, DataRow, Dialog, Field, Input, PageBody, PageHeader, Panel, Section, Select } from '@ayon/ui';
import { accountDocumentLabel, at } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import { LOCALE, ago, ayon, formError } from '../../_lib/api';
import { BackupCodesRow, TelegramRow, TwoFactorSetup } from '../../_lib/two-factor';
import { useMe } from '../../_lib/me';
import { useAccount, type Account } from '../../_lib/account';
import { FixAccountForm, ReviewBadge, ReviewBanner } from '../../_lib/review';
import { ChangeEmail } from './email-change';
import { DocumentFields, DocumentRows, documentIds, documentsChanged, documentsUploading, savedDocuments, type FormDocuments } from '../../_lib/documents';
import { BankSection, CompanySection, useDetails } from './company';
import { SshKeysRow } from './ssh-keys';

const loadProfile = () => ayon('GET /v1/profile', {});
type Profile = Awaited<ReturnType<typeof loadProfile>>;
const LOCALES: { value: Locale; key: 'localeRu' | 'localeTg' | 'localeEn' }[] = [
  { value: 'ru', key: 'localeRu' }, { value: 'tg', key: 'localeTg' }, { value: 'en', key: 'localeEn' },
];
const dateTime = (d: Date) => new Intl.DateTimeFormat(LOCALE, { dateStyle: 'short', timeStyle: 'short' }).format(d);

export default function ProfilePage() {
  const { me, reload } = useMe();
  const { account } = useAccount();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const reloadProfile = useCallback(async () => {
    try { setProfile(await loadProfile()); } catch (e) { setError(formError(e).message); }
  }, []);
  useEffect(() => { void reloadProfile(); }, [reloadProfile]);
  const changeEmail = <ChangeEmail onSent={reloadProfile} />;
  return (
    <PageBody>
      <PageHeader title={at('profileTitle', LOCALE)} subtitle={at('profileLead', LOCALE)} />
      {error && <Callout tone="bad">{error}</Callout>}
      {account?.reviewStatus === 'returned' ? (
        <section id="account">
          <Section title={at('accountData', LOCALE)}>
            <ReviewBanner account={account} action={false} />
            <FixAccountForm onDone={reload} emailAction={changeEmail} />
          </Section>
        </section>
      ) : profile && (
        <PersonalSection account={account} profile={profile} onSaved={async () => { await Promise.all([reloadProfile(), reload()]); }} changeEmail={changeEmail} />
      )}
      {account?.kind === 'company' && account.reviewStatus !== 'returned' && <CompanySection account={account} />}
      {account?.kind === 'company' && <BankSection account={account} />}
      <Section title={at('security', LOCALE)}><Panel className="gap-0 py-1.5">
        <DataRow label={at('twoFactorTitle', LOCALE)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-3">
              <Badge tone={me.totpEnabled ? 'ok' : 'mute'}>{at(me.totpEnabled ? 'enabled' : 'disabled', LOCALE)}</Badge>
              <span className="text-sm text-muted">{at('twoFactorRowHint', LOCALE)}</span>
            </span>
            {me.totpEnabled ? <DisableTotp onDone={reload} /> : <EnableTotp onDone={reload} />}
          </div>
        </DataRow>
        {me.totpEnabled && me.backupCodesLeft !== null && <BackupCodesRow left={me.backupCodesLeft} onDone={reload} />}
        <TelegramRow linked={me.telegramLinked} onChange={reload} />
        <DataRow label={at('password', LOCALE)}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-body">{at('passwordChangedAgo', LOCALE, { ago: ago(me.passwordChangedAt) })}</span>
            <ChangePassword />
          </div>
        </DataRow>
        <SshKeysRow />
      </Panel></Section>
    </PageBody>
  );
}

/**
 * «Личные данные» (spec account-profile → Personal details): ФИО и язык писем; телефон и почта — только чтение,
 * почта меняется через ссылку. ФИО и фото паспорта владельца проверенного аккаунта частного лица — через диалог «Данные уйдут на проверку».
 */
function PersonalSection({ account, profile, onSaved, changeEmail }: { account: Account | undefined; profile: Profile; onSaved: () => Promise<void>; changeEmail: ReactNode }) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [locale, setLocale] = useState<Locale>(profile.locale);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const isPerson = account?.kind === 'person';
  const { d, reload: reloadDetails } = useDetails(isPerson ? account.id : undefined);
  const [docs, setDocs] = useState<FormDocuments>({});
  useEffect(() => { if (d) setDocs(savedDocuments(d.documents)); }, [d]);
  const reviewedChanged = fullName.trim() !== profile.fullName || documentsChanged(docs);

  async function save() {
    setBusy(true); setError(''); setFields({}); setNotice('');
    try {
      await ayon('PATCH /v1/profile', { body: { fullName, locale, ...(isPerson ? { documents: documentIds(docs) } : {}) } });
      setNotice(at('changesSaved', LOCALE));
      await Promise.all([onSaved(), reloadDetails()]);
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      // Имя общее для всех аккаунтов: выбрана компания, а паспорта не хватает у аккаунта частного лица — поля здесь нет.
      const passport = !isPerson && f.fields['documents.passportFront'];
      if (passport) setError(`${accountDocumentLabel.passport_front[LOCALE]}: ${passport}`);
      else if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (reviewedChanged && account?.kind === 'person' && account.reviewStatus === 'approved') setConfirm(true);
    else void save();
  }

  return (
    <Section title={at('personalData', LOCALE)}>
      <Panel className="gap-0">
        {account && <DataRow label={at('reviewStatus', LOCALE)}><ReviewBadge account={account} /></DataRow>}
        <DataRow label={at('phone', LOCALE)}>
          <span className="flex flex-col items-end gap-0.5">
            <span>{profile.phone ?? '—'}</span>
            <span className="text-sm font-normal text-muted">{at('phoneReadOnly', LOCALE)}</span>
          </span>
        </DataRow>
        <DataRow label={at('email', LOCALE)}>
          <span className="flex flex-col items-end gap-2">
            <span className="flex flex-wrap items-center justify-end gap-3"><span className="break-all">{profile.email}</span>{changeEmail}</span>
            {profile.pendingEmail && (
              <span className="text-sm font-normal text-muted">
                {at('pendingEmail', LOCALE, { email: profile.pendingEmail.newEmail, until: dateTime(profile.pendingEmail.expiresAt) })}
              </span>
            )}
          </span>
        </DataRow>
        <form onSubmit={submit} className="flex flex-col gap-4 pt-4" noValidate>
          {error && <Callout tone="bad">{error}</Callout>}
          {notice && <Callout tone="ok">{notice}</Callout>}
          <Field label={at(account?.kind === 'company' ? 'contactName' : 'fullName', LOCALE)} error={fields.fullName}>
            <Input autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          {isPerson && d && (account.reviewStatus === 'pending'
            ? <DocumentRows documents={d.documents} ownerOf={account.memberRole === 'owner' ? account.id : undefined} />
            : <DocumentFields kind="person" ownerOf={account.memberRole === 'owner' ? account.id : undefined} value={docs} onChange={setDocs} errors={fields} onPicked={(k) => setFields(({ [k]: _, ...rest }) => rest)} />)}
          <Field label={at('mailLanguage', LOCALE)} error={fields.locale}>
            <Select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
              {LOCALES.map((l) => <option key={l.value} value={l.value}>{at(l.key, LOCALE)}</option>)}
            </Select>
          </Field>
          <div><Button type="submit" loading={busy} disabled={(!reviewedChanged && locale === profile.locale) || documentsUploading(docs)}>{at('saveChanges', LOCALE)}</Button></div>
        </form>
      </Panel>
      <Dialog open={confirm} onOpenChange={setConfirm} title={at('resubmitTitle', LOCALE)} description={at('resubmitLead', LOCALE)}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirm(false)}>{at('cancel', LOCALE)}</Button>
          <Button onClick={() => { setConfirm(false); void save(); }}>{at('send', LOCALE)}</Button>
        </>} />
    </Section>
  );
}

function EnableTotp({ onDone }: { onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    // Закрыли окно со списком кодов крестиком — защита уже включена, статус перечитываем.
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) void onDone(); }} title={at('twoFactorTitle', LOCALE)} description={at('twoFactorRowHint', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('configure', LOCALE)}</Button>}>
      {open && <TwoFactorSetup onDone={async () => { setOpen(false); await onDone(); }} secondary={<Button type="button" variant="ghost" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>} />}
    </Dialog>
  );
}

function DisableTotp({ onDone }: { onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/auth/totp/disable', { body: { code } });
      setOpen(false); setCode('');
      await onDone();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('disable', LOCALE)} description={at('totpLead', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('disable', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('totpCode', LOCALE)}>
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Button type="submit" variant="danger" loading={busy} disabled={code.length !== 6}>{at('disable', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}

function ChangePassword() {
  const { reload } = useMe();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/auth/password/change', { body: { currentPassword: current, newPassword: next } });
      // Другие сессии закрыты; эта остаётся — обновляем «Изменён …».
      setOpen(false); setCurrent(''); setNext('');
      await reload();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('change', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('change', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('currentPassword', LOCALE)} error={fields.currentPassword}>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={at('newPassword', LOCALE)} hint={at('passwordHint', LOCALE)} error={fields.newPassword}>
          <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Button type="submit" loading={busy} disabled={!current || !next}>{at('savePassword', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
