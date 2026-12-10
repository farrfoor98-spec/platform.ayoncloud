'use client';
/** Страницы кабинета — только после входа: без сессии (401) — на «Вход в кабинет». Каркас и меню — по артборду F-Dashboard. */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AccountSwitcher, AppShell, LocaleProvider } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../_lib/api';
import { MeContext, loadMe, type Me } from '../_lib/me';
import { HomeIcon, LogoutIcon, ReceiptIcon, ServerIcon, ServerPlusIcon, UserIcon } from '../_lib/icons';

export default function CabinetLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  const reload = useCallback(async () => {
    try {
      setMe(await loadMe());
    } catch (e) {
      if (formError(e).status === 401) router.replace('/login');
    }
  }, [router]);
  useEffect(() => { void reload(); }, [reload]);

  async function logout() {
    await ayon('POST /v1/auth/logout', {}).catch(() => undefined);
    router.replace('/login');
  }

  if (!me) return null;
  return (
    <LocaleProvider locale={LOCALE}>
      <MeContext.Provider value={{ me, reload }}>
        <AppShell
          brand={<span className="text-lg font-semibold text-brand">{at('brand', LOCALE)}</span>}
          account={<AccountSwitcher name={me.fullName} subtitle={me.email} initial={me.fullName.slice(0, 1).toUpperCase()} />}
          groups={[
            { title: at('mainMenu', LOCALE), items: [
              { href: '/', label: at('overview', LOCALE), icon: <HomeIcon />, active: path === '/' },
              { href: '/servers', label: at('serversTitle', LOCALE), icon: <ServerIcon />, active: path.startsWith('/servers') },
              { href: '/order', label: at('newServer', LOCALE), icon: <ServerPlusIcon />, active: path.startsWith('/order') },
              { href: '/invoices', label: at('invoicesTitle', LOCALE), icon: <ReceiptIcon />, active: path.startsWith('/invoices') },
            ] },
            { title: at('settingsMenu', LOCALE), items: [{ href: '/profile', label: at('profileTitle', LOCALE), icon: <UserIcon />, active: path === '/profile' }] },
          ]}
          sidebarFooter={
            <button type="button" onClick={logout} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-base text-body hover:bg-surface">
              <LogoutIcon />{at('logout', LOCALE)}
            </button>
          }
        >
          {children}
        </AppShell>
      </MeContext.Provider>
    </LocaleProvider>
  );
}
