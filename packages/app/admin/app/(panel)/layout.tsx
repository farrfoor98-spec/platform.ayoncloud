'use client';
/** Страницы админки — только сотрудникам после входа с кодом из приложения. Пункты меню — по роли. */
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AccountSwitcher, AppShell, LocaleProvider, type NavGroup } from '@ayon/ui';
import { at, staffRoleLabel } from '@ayon/dictionary';
import type { StaffRole } from '@ayon/types';
import { LOCALE, ayon, formError } from '../_lib/api';
import { MeContext, loadMe, type Me } from '../_lib/me';
import { BellIcon, BoxIcon, ChatIcon, CheckIcon, ServerIcon, LogoutIcon, MapPinIcon, ReceiptIcon, TagIcon, UserIcon, UsersIcon } from '../_lib/icons';

export default function PanelLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    loadMe().then(setMe, (e) => { if ([401, 403].includes(formError(e).status)) router.replace('/login'); });
  }, [router]);

  async function logout() {
    await ayon('POST /v1/admin/auth/logout', {}).catch(() => undefined);
    router.replace('/login');
  }

  if (!me) return null;
  // Группы и иконки — по артборду F-AdminClients; «Очередь выдачи» — инженер и администратор; «Заказы» и «Платежи» видят все сотрудники (подтверждает оплату бухгалтер и администратор); «Сотрудники», «Регионы и дата-центры» и «Уведомления» видит только администратор, «Проверка клиентов» — модератор и администратор; «Тарифы и цены» — все сотрудники.
  const moderates = me.role === 'moderator' || me.role === 'admin';
  const provisions = me.role === 'engineer' || me.role === 'admin'; // «Очередь выдачи» (change add-manual-provisioning)
  const groups: NavGroup[] = [
    { title: at('accountingMenu', LOCALE), items: [
      ...(provisions ? [{ href: '/provisioning', label: at('queueTitle', LOCALE), icon: <ServerIcon />, active: path === '/provisioning' }] : []),
      // «Обращения» (change add-support-tickets) — тем же, кто выдаёт: engineer и admin
      ...(provisions ? [{ href: '/tickets', label: at('ticketsTitle', LOCALE), icon: <ChatIcon />, active: path.startsWith('/tickets') }] : []),
      { href: '/orders', label: at('ordersTitle', LOCALE), icon: <BoxIcon />, active: path === '/orders' },
      { href: '/payments', label: at('paymentsTitle', LOCALE), icon: <ReceiptIcon />, active: path === '/payments' },
      { href: '/clients', label: at('clientsTitle', LOCALE), icon: <UsersIcon />, active: path === '/clients' },
      ...(moderates ? [{ href: '/reviews', label: at('reviewsTitle', LOCALE), icon: <CheckIcon />, active: path === '/reviews' }] : []),
      { href: '/catalog', label: at('catalogTitle', LOCALE), icon: <TagIcon />, active: path === '/catalog' },
    ] },
    ...(me.role === 'admin' ? [{ title: at('settingsMenu', LOCALE), items: [
      { href: '/staff', label: at('staffTitle', LOCALE), icon: <UserIcon />, active: path === '/staff' },
      { href: '/regions', label: at('regionsTitle', LOCALE), icon: <MapPinIcon />, active: path === '/regions' },
      { href: '/notifications', label: at('notificationsTitle', LOCALE), icon: <BellIcon />, active: path === '/notifications' }, // add-notifications
    ] }] : []),
  ];
  const role = staffRoleLabel[me.role as StaffRole]?.[LOCALE] ?? me.role;
  return (
    <LocaleProvider locale={LOCALE}>
      <MeContext.Provider value={me}>
        <AppShell
          brand={<span className="text-lg font-semibold text-brand">{at('brand', LOCALE)}</span>}
          account={<AccountSwitcher name={me.fullName} subtitle={at('staffTeam', LOCALE, { role })} initial={me.fullName.slice(0, 1).toUpperCase()} />}
          groups={groups}
          sidebarFooter={
            <button type="button" onClick={logout} className="flex min-h-10 w-full items-center gap-2.5 rounded-sm px-2 text-base text-ink transition-colors hover:bg-subtle">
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
