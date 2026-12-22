'use client';
/**
 * «Обзор» по артборду F-Dashboard: приветствие, «Требует внимания» (серверы, которые готовятся, — ход заказа и время готовности),
 * «Ваши услуги», «Дата-центры». Над разделами — статус проверки данных (spec account-moderation).
 * Услуги — GET /v1/services (change add-manual-provisioning); пароля в списках нет.
 */
import Link from 'next/link';
import { Breadcrumbs, Callout, EmptyState, PageBody, PageHeader, Panel, RegionMap, Section, buttonClasses } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../_lib/api';
import { useMe } from '../_lib/me';
import { useMapRegions } from '../_lib/regions-context';
import { ReviewBanner } from '../_lib/review';
import { useAccount } from '../_lib/account';
import { useLoad } from '../_lib/billing';
import { AttentionList, ServicesTable, inProgress, loadServices } from '../_lib/services';
import { DomainStatusBadge, daysLeft, loadDomains, type DomainItem } from '../_lib/domains';

function greeting(name: string, now = new Date()): string {
  const h = now.getHours();
  return at(h >= 5 && h < 12 ? 'greetingMorning' : h >= 12 && h < 18 ? 'greetingDay' : 'greetingEvening', LOCALE, { name });
}

/** Карточка домена в «Требует внимания»: «истекает через N дн.» / «истёк» и «Продлить» — на счёт или на страницу доменов. */
function DomainAttention({ domain: d }: { domain: DomainItem }) {
  const line = d.status === 'expired' || !d.expiresAt
    ? at('domainExpiredLine', LOCALE, { domain: d.fqdn })
    : at('domainExpiresInDays', LOCALE, { domain: d.fqdn, n: String(Math.max(daysLeft(d.expiresAt), 0)) });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
      <span className="flex min-w-0 flex-col gap-1">
        <span className="break-all font-semibold text-ink">{line}</span>
        <DomainStatusBadge status={d.status} />
      </span>
      <Link href={d.openRenewalInvoiceId ? `/invoices/${d.openRenewalInvoiceId}` : '/domains'} className={buttonClasses({ size: 'sm' })}>{at('domainRenew', LOCALE)}</Link>
    </div>
  );
}

export default function OverviewPage() {
  const { me } = useMe();
  const { account } = useAccount();
  const regions = useMapRegions();
  const { data: services, error } = useLoad(loadServices, []);
  const firstName = me.fullName.trim().split(/\s+/)[0] ?? me.fullName;
  const preparing = services?.filter(inProgress) ?? [];
  // Домены «Скоро истекает» и «Истёк» (add-domain-ordering); ошибка загрузки доменов обзор не ломает.
  const { data: domains } = useLoad(loadDomains, []);
  const expiring = domains?.filter((d) => d.status === 'expiring' || d.status === 'expired') ?? [];
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('overview', LOCALE) }]} />
      <PageHeader title={greeting(firstName)} subtitle={at('overviewLead', LOCALE)} />
      <ReviewBanner account={account} />
      {error && <Callout tone="bad">{error.message}</Callout>}
      {(preparing.length > 0 || expiring.length > 0) && (
        <Section title={at('attentionTitle', LOCALE)}>
          <div className="flex flex-col gap-3">
            {preparing.length > 0 && <AttentionList items={preparing} />}
            {expiring.map((d) => <DomainAttention key={d.id} domain={d} />)}
          </div>
        </Section>
      )}
      <div className={regions ? 'grid gap-4 xl:grid-cols-[3fr_2fr]' : 'grid gap-4'}>
        <Section title={at('servicesTitle', LOCALE)} className="min-w-0"
          actions={services && services.length > 0 ? <Link href="/servers" className="text-base font-semibold text-brand hover:underline">{at('allServers', LOCALE)}</Link> : undefined}>
          {services && services.length > 0 ? <ServicesTable items={services.slice(0, 5)} /> : (
            <Panel className="flex-1 justify-center">
              {services && (
                <EmptyState title={at('servicesEmpty', LOCALE)} action={<Link href="/order/vps" className={buttonClasses({ size: 'sm' })}>{at('newVps', LOCALE)}</Link>}>
                  {at('servicesEmptyLead', LOCALE)}
                </EmptyState>
              )}
            </Panel>
          )}
        </Section>
        {/* Карточка «Дата-центры» (spec regions): данные с сервера; API недоступен — карточки нет, страница работает. */}
        {regions && (
          <Section title={at('datacentersTitle', LOCALE)} description={at('datacentersLead', LOCALE)}>
            <Panel className="flex justify-center p-5">
              <RegionMap regions={regions} locale={LOCALE} width={320} />
            </Panel>
          </Section>
        )}
      </div>
    </PageBody>
  );
}
