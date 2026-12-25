'use client';
/**
 * «Компания» и «Банковские реквизиты» выбранного аккаунта компании (spec account-profile → Company details, Bank details).
 * Название, ИНН, адрес проверенной компании меняются только после диалога «Данные уйдут на проверку…»; «На проверке» — только чтение.
 * Реквизиты банка меняются без проверки в любом статусе.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, DataRow, Dialog, Field, Input, Panel, Section } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';
import type { Account } from '../../_lib/account';
import { DocumentFields, DocumentRows, documentIds, documentsChanged, documentsUploading, savedDocuments, type FormDocuments } from '../../_lib/documents';

const loadDetails = (id: string) => ayon('GET /v1/accounts/:id', { params: { id } });
type Details = Awaited<ReturnType<typeof loadDetails>>;

/** id = undefined — у аккаунта нет данных для этой секции, запрос не нужен. */
export function useDetails(id: string | undefined) {
  const [d, setD] = useState<Details | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    if (!id) { setD(null); return; }
    try { setD(await loadDetails(id)); } catch (e) { setError(formError(e).message); }
  }, [id]);
  useEffect(() => { void reload(); }, [reload]);
  return { d, error, reload };
}

type Company = { name: string; taxId: string; legalAddress: string };

export function CompanySection({ account }: { account: Account }) {
  const { reload: reloadMe } = useMe();
  const { d, error: loadError, reload } = useDetails(account.id);
  const [v, setV] = useState<Company | null>(null);
  const [docs, setDocs] = useState<FormDocuments>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (d?.company) { setV({ ...d.company }); setDocs(savedDocuments(d.documents)); } }, [d]);

  if (loadError) return <Section title={at('companySection', LOCALE)}><Callout tone="bad">{loadError}</Callout></Section>;
  if (!d?.company || !v) return null;
  const current = d.company;

  if (account.reviewStatus === 'pending') {
    return (
      <Section title={at('companySection', LOCALE)}>
        <Panel className="gap-1.5">
          <Callout tone="info">{at('reviewLocked', LOCALE)}</Callout>
          <DataRow label={at('companyName', LOCALE)}>{current.name}</DataRow>
          <DataRow label={at('taxId', LOCALE)}>{current.taxId}</DataRow>
          <DataRow label={at('legalAddress', LOCALE)}>{current.legalAddress}</DataRow>
          <DocumentRows documents={d.documents} ownerOf={account.memberRole === 'owner' ? account.id : undefined} />
        </Panel>
      </Section>
    );
  }

  const changed = v.name.trim() !== current.name || v.taxId.trim() !== current.taxId || v.legalAddress.trim() !== current.legalAddress || documentsChanged(docs);
  async function save() {
    setBusy(true); setError(''); setFields({}); setNotice('');
    try {
      await ayon('PATCH /v1/accounts/:id', { params: { id: account.id }, body: { company: v!, documents: documentIds(docs) } });
      setNotice(at('changesSaved', LOCALE));
      await Promise.all([reload(), reloadMe()]);
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!changed) return;
    if (account.reviewStatus === 'approved') setConfirm(true);
    else void save();
  }
  const input = (k: keyof Company, extra: Record<string, string> = {}) => <Input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} />;

  return (
    <Section title={at('companySection', LOCALE)}>
      <Panel><form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        {notice && <Callout tone="ok">{notice}</Callout>}
        <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))]">
        <Field label={at('companyName', LOCALE)} error={fields['company.name']}>{input('name', { autoComplete: 'organization' })}</Field>
        <Field label={at('taxId', LOCALE)} error={fields['company.taxId']}>{input('taxId', { inputMode: 'numeric' })}</Field>
        <Field label={at('legalAddress', LOCALE)} error={fields['company.legalAddress']}>{input('legalAddress')}</Field>
        </div>
        <DocumentFields kind="company" ownerOf={account.memberRole === 'owner' ? account.id : undefined} value={docs} onChange={setDocs} errors={fields} onPicked={(k) => setFields(({ [k]: _, ...rest }) => rest)} />
        <div><Button type="submit" loading={busy} disabled={!changed || documentsUploading(docs)}>{at('saveChanges', LOCALE)}</Button></div>
      </form></Panel>
      <Dialog open={confirm} onOpenChange={setConfirm} title={at('resubmitTitle', LOCALE)} description={at('resubmitLead', LOCALE)}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirm(false)}>{at('cancel', LOCALE)}</Button>
          <Button onClick={() => { setConfirm(false); void save(); }}>{at('send', LOCALE)}</Button>
        </>} />
    </Section>
  );
}

type Bank = { bankName: string; bic: string; account: string; corrAccount: string };
const emptyBank: Bank = { bankName: '', bic: '', account: '', corrAccount: '' };

export function BankSection({ account }: { account: Account }) {
  const { d, error: loadError, reload } = useDetails(account.id);
  const [v, setV] = useState<Bank | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d) setV(d.bank ? { ...d.bank, corrAccount: d.bank.corrAccount ?? '' } : emptyBank); }, [d]);

  if (loadError) return <Section title={at('bankSection', LOCALE)}><Callout tone="bad">{loadError}</Callout></Section>;
  if (!v) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({}); setNotice('');
    try {
      await ayon('PATCH /v1/accounts/:id', { params: { id: account.id }, body: { bank: { ...v!, corrAccount: v!.corrAccount.trim() || null } } });
      setNotice(at('changesSaved', LOCALE));
      await reload();
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  const input = (k: keyof Bank, extra: Record<string, string> = {}) => <Input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} />;

  return (
    <Section title={at('bankSection', LOCALE)} description={at('bankHint', LOCALE)}>
      <Panel><form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        {notice && <Callout tone="ok">{notice}</Callout>}
        <Field label={at('bankName', LOCALE)} error={fields['bank.bankName']}>{input('bankName')}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={at('bic', LOCALE)} error={fields['bank.bic']}>{input('bic', { inputMode: 'numeric' })}</Field>
          <Field label={at('bankAccount', LOCALE)} error={fields['bank.account']}>{input('account', { inputMode: 'numeric' })}</Field>
        </div>
        <Field label={at('corrAccount', LOCALE)} hint={at('optional', LOCALE)} error={fields['bank.corrAccount']}>{input('corrAccount', { inputMode: 'numeric' })}</Field>
        <div><Button type="submit" loading={busy}>{at('saveChanges', LOCALE)}</Button></div>
      </form></Panel>
    </Section>
  );
}
