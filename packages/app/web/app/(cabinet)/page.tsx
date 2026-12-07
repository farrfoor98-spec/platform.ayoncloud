'use client';
/**
 * «Обзор» по артборду F-Dashboard: приветствие, «Ваши услуги», «Дата-центры».
 * Списка услуг в API пока нет — показываем пустое состояние. Над разделами — статус проверки данных (spec account-moderation).
 * TODO(change add-phase1-order-flow): таблица услуг из GET /v1/services; кнопки управления — по service.capabilities.
 */
import { Breadcrumbs, EmptyState, PageBody, PageHeader, Panel, RegionMap, Section } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../_lib/api';
import { useMe } from '../_lib/me';
import { REGIONS } from '../_lib/regions';
import { ReviewBanner } from '../_lib/review';

function greeting(name: string, now = new Date()): string {
  const h = now.getHours();
  return at(h >= 5 && h < 12 ? 'greetingMorning' : h >= 12 && h < 18 ? 'greetingDay' : 'greetingEvening', LOCALE, { name });
}

export default function OverviewPage() {
  const { me } = useMe();
  const firstName = me.fullName.trim().split(/\s+/)[0] ?? me.fullName;
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('overview', LOCALE) }]} />
      <PageHeader title={greeting(firstName)} subtitle={at('overviewLead', LOCALE)} />
      <ReviewBanner account={me.accounts[0]} />
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Section title={at('servicesTitle', LOCALE)}>
          <Panel className="flex-1 justify-center">
            <EmptyState title={at('servicesEmpty', LOCALE)}>{at('servicesEmptyLead', LOCALE)}</EmptyState>
          </Panel>
        </Section>
        <Section title={at('datacentersTitle', LOCALE)} description={at('datacentersLead', LOCALE)}>
          <Panel className="flex justify-center p-5">
            <RegionMap regions={REGIONS} locale={LOCALE} width={380} />
          </Panel>
        </Section>
      </div>
    </PageBody>
  );
}
