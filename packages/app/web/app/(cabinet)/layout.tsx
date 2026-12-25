'use client';
/**
 * Страницы кабинета — только после входа: без сессии (401) — на «Вход в кабинет». Каркас и меню — по артборду F-Dashboard.
 * Переключатель аккаунта (change add-account-profile): меню аккаунтов и «Добавить компанию»; смена аккаунта перерисовывает страницу.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AccountSwitcher, AppShell, Button, Callout, Dialog, Field, Input, LinkProvider, LocaleProvider, Logo, Menu, MenuHeader, MenuItem, MenuSeparator, ThemeSwitch } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError, selectAccount } from '../_lib/api';
import { MeContext, loadMe, type Me } from '../_lib/me';
import { AccountContext, pickAccountId, rememberAccountId } from '../_lib/account';
import { DocumentFields, documentIds, documentsUploading, type FormDocuments } from '../_lib/documents';
import { ReviewBadge } from '../_lib/review';
import { ChatIcon, GlobeIcon, HomeIcon, LogoutIcon, ReceiptIcon, ServerIcon, ServerPlusIcon, UserIcon } from '../_lib/icons';
import logo from '../_assets/ayon-cloud.png';

export default function CabinetLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [accountId, setAccountId] = useState<string>();
  const [adding, setAdding] = useState(false);

  /** fresh — первый вход: заголовок аккаунта прошлой сессии не отправляем, пока не сверили его с me.accounts. */
  const load = useCallback(async (fresh: boolean, prefer?: string) => {
    try {
      if (fresh) selectAccount(undefined);
      const m = await loadMe();
      if (prefer) rememberAccountId(prefer);
      const id = pickAccountId(m.accounts);
      selectAccount(id);
      setAccountId(id);
      setMe(m);
    } catch (e) {
      if (formError(e).status === 401) router.replace('/login');
    }
  }, [router]);
  // Каркас между страницами не перезагружается: профиль и ограничение аккаунта обновляем при каждом переходе.
  const first = useRef(true);
  useEffect(() => { void load(first.current); first.current = false; }, [load, path]);
  const reload = useCallback(() => load(false), [load]);
  const switchTo = useCallback((id: string) => load(false, id), [load]);

  async function logout() {
    await ayon('POST /v1/auth/logout', {}).catch(() => undefined);
    selectAccount(undefined);
    router.replace('/login');
  }

  if (!me) return null;
  const account = me.accounts.find((a) => a.id === accountId);
  const name = account?.name ?? me.fullName;
  return (
    <LocaleProvider locale={LOCALE}><LinkProvider component={Link}>
      <MeContext.Provider value={{ me, reload }}>
        <AccountContext.Provider value={{ account, switchTo }}>
          <AppShell
            brand={<Logo src={logo.src} label={at('brand', LOCALE)} />}
            footer={<ThemeSwitch label={at('darkTheme', LOCALE)} />}
            account={
              <Menu label={at('accountsMenu', LOCALE)} side="top" trigger={
                <AccountSwitcher name={name} initial={name.slice(0, 1).toUpperCase()}
                  subtitle={account ? at(account.kind === 'company' ? 'companyAccount' : 'personAccount', LOCALE) : me.email} />
              }>
                <MenuHeader title={me.fullName} subtitle={me.email} />
                {me.accounts.length > 1 && (
                  <>
                    {me.accounts.map((a) => (
                      <MenuItem key={a.id} selected={a.id === accountId} onSelect={() => { if (a.id !== accountId) void switchTo(a.id); }}>
                        <span className="truncate">{a.name}</span><ReviewBadge account={a} />
                      </MenuItem>
                    ))}
                    <MenuSeparator />
                  </>
                )}
                <MenuItem onSelect={() => setAdding(true)}>{at('addCompany', LOCALE)}</MenuItem>
                <MenuSeparator />
                <MenuItem tone="danger" icon={<LogoutIcon />} onSelect={() => void logout()}>{at('logout', LOCALE)}</MenuItem>
              </Menu>
            }
            groups={[
              { title: at('mainMenu', LOCALE), items: [
                { href: '/', label: at('overview', LOCALE), icon: <HomeIcon />, active: path === '/' },
                { href: '/servers', label: at('serversTitle', LOCALE), icon: <ServerIcon />, active: path.startsWith('/servers') },
                { href: '/order', label: at('newServer', LOCALE), icon: <ServerPlusIcon />, active: path.startsWith('/order') },
                { href: '/domains', label: at('domainsTitle', LOCALE), icon: <GlobeIcon />, active: path.startsWith('/domains') },
                { href: '/invoices', label: at('invoicesTitle', LOCALE), icon: <ReceiptIcon />, active: path.startsWith('/invoices') },
                { href: '/support', label: at('supportTitle', LOCALE), icon: <ChatIcon />, active: path.startsWith('/support') },
              ] },
              { title: at('settingsMenu', LOCALE), items: [{ href: '/profile', label: at('profileTitle', LOCALE), icon: <UserIcon />, active: path === '/profile' }] },
            ]}
          >
            {/* key: при смене аккаунта страница монтируется заново и заново загружает свои данные. */}
            <div key={accountId} className="flex min-w-0 flex-1 flex-col">
              {account?.blockedReason != null && (
                <div className="w-full px-4 pt-6 md:px-8">
                  <Callout tone="bad">{at('restrictedBanner', LOCALE, { reason: account.blockedReason })}</Callout>
                </div>
              )}
              {children}
            </div>
          </AppShell>
          <AddCompany open={adding} onOpenChange={setAdding} onCreated={async (id) => { setAdding(false); await switchTo(id); router.push('/'); }} />
        </AccountContext.Provider>
      </MeContext.Provider>
    </LinkProvider></LocaleProvider>
  );
}

/** «Добавить компанию»: название, ИНН, адрес, шаҳодатнома. Новая компания — «На проверке» (spec account-profile → Additional company). */
function AddCompany({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => Promise<void> }) {
  const [v, setV] = useState({ name: '', taxId: '', legalAddress: '' });
  const [docs, setDocs] = useState<FormDocuments>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      const r = await ayon('POST /v1/accounts', { body: { ...v, documents: documentIds(docs) } });
      setV({ name: '', taxId: '', legalAddress: '' });
      setDocs({});
      await onCreated(r.id);
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }
  const input = (k: keyof typeof v, extra: Record<string, string> = {}) => <Input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} />;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={at('addCompany', LOCALE)} description={at('addCompanyLead', LOCALE)}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label={at('companyName', LOCALE)} error={fields.name}>{input('name', { autoComplete: 'organization' })}</Field>
        <Field label={at('taxId', LOCALE)} error={fields.taxId}>{input('taxId', { inputMode: 'numeric' })}</Field>
        <Field label={at('legalAddress', LOCALE)} error={fields.legalAddress}>{input('legalAddress')}</Field>
        <DocumentFields kind="company" value={docs} onChange={setDocs} errors={fields} onPicked={(k) => setFields(({ [k]: _, ...rest }) => rest)} />
        <Button type="submit" loading={busy} disabled={documentsUploading(docs)}>{at('addCompany', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
