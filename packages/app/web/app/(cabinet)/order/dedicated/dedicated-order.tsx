'use client';
/**
 * Выделенный сервер (spec ordering → Dedicated server order): карточки сборок, затем на той же странице
 * дата-центр, ОС, срок и серверный итог. Сборка «Под заказ» заказывается с текстом «Под заказ — выдача до 5 рабочих дней».
 */
import { useState } from 'react';
import { Breadcrumbs, Callout, Checkbox, EmptyState, Field, Input, Money, PageBody, PageHeader, Panel, RadioCardGroup, Section, StatusPill, Button } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../../_lib/api';
import { useRestricted } from '../../../_lib/account';
import type { Catalog } from '../../../_lib/catalog';
import { useMapRegions } from '../../../_lib/regions-context';
import {
  FooterTotal, HOSTNAME, PeriodPicker, PlacePicker, PriceRows, placeDefaults, placeReady, specsText,
  useCheckout, useOrderChoice, usePlan, useQuote, type CheckoutFailure, type OrderChoice,
} from '../../../_lib/order';

export function DedicatedOrder({ catalog }: { catalog: Catalog | null }) {
  const { choice, update } = useOrderChoice('ded');
  const regions = useMapRegions();
  const plan = usePlan(catalog, choice.plan, 'dedicated');
  const { quote, loading, error: quoteError, refresh } = useQuote(plan?.id ?? '', choice.period, []);
  const { submit, busy } = useCheckout('dedicated');
  const restricted = useRestricted();
  const [failure, setFailure] = useState<CheckoutFailure | null>(null);
  const [terms, setTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);

  const builds = catalog?.plans.filter((p) => p.kind === 'dedicated') ?? [];
  const change = (patch: Partial<OrderChoice>) => { setFailure(null); update(patch); };
  const ready = placeReady(plan, regions, { ...choice, addons: [] }) && !!quote && !busy;
  const planGone = !!choice.plan && !plan;

  async function order() {
    if (!terms) return setTermsError(true);
    const f = await submit({ ...choice, addons: [] }, quote!.total);
    if (!f) return;
    setFailure(f);
    if (f.code === 'price_changed') refresh();
  }

  const header = (
    <>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('newServer', LOCALE), href: '/order' }, { label: at('newDedicated', LOCALE) }]} />
      <PageHeader title={at('newDedicated', LOCALE)} />
    </>
  );
  if (!catalog) return <PageBody>{header}<Callout tone="bad">{at('catalogLoadFailed', LOCALE)}</Callout></PageBody>;

  return (
    <PageBody>
      {header}
      <Section title={at('build', LOCALE)}>
        {(planGone || (failure?.step === 1)) && <div className="px-1.5 pb-2"><Callout tone="bad">{failure?.message ?? at('planUnavailableText', LOCALE)}</Callout></div>}
        {builds.length === 0
          ? <Panel><EmptyState title={at('plansSoon', LOCALE)}>{at('plansSoonText', LOCALE)}</EmptyState></Panel>
          : (
            <Panel><RadioCardGroup label={at('build', LOCALE)} value={plan?.id ?? ''}
              onValueChange={(id) => { const b = builds.find((x) => x.id === id)!; change({ plan: id, ...placeDefaults(b, catalog, regions, choice) }); }}
              items={builds.map((b) => ({
                value: b.id, label: b.name,
                description: (
                  <span className="flex flex-col items-start gap-1">
                    {specsText(b).split(' · ').map((line) => <span key={line}>{line}</span>)}
                    {b.status === 'on_request' && <><StatusPill kind="plan" status="on_request" locale={LOCALE} />{at('onRequestNote', LOCALE)}</>}
                  </span>
                ),
                aside: <><Money dirams={b.priceMonthly} locale={LOCALE} /><span className="text-sm font-normal text-muted">{at('perMonth', LOCALE)}</span></>,
              }))} /></Panel>
          )}
      </Section>

      {plan && (
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
          <Section title={at('stepPlace', LOCALE)}>
            <Panel className="gap-5">
              <PlacePicker plan={plan} catalog={catalog} regions={regions} choice={choice} update={change}
                regionError={failure?.code === 'region_unavailable' ? failure.message : undefined}
                osError={failure?.code === 'os_unavailable' ? failure.message : undefined} />
              <Field label={at('hostname', LOCALE)} hint={at('hostnameHint', LOCALE)} error={!HOSTNAME.test(choice.name) && choice.name ? at('hostnameInvalid', LOCALE) : undefined}>
                <Input value={choice.name} maxLength={63} autoComplete="off" spellCheck={false} onChange={(e) => change({ name: e.target.value.toLowerCase() })} />
              </Field>
              <div className="flex flex-col gap-2">
                <span className="text-md font-semibold text-ink">{at('period', LOCALE)}</span>
                <PeriodPicker catalog={catalog} choice={choice} update={change} />
              </div>
            </Panel>
          </Section>
          <Section title={at('stepReview', LOCALE)}>
            <Panel className="gap-0">
              {failure && failure.step >= 4 && <div className="pb-3"><Callout tone="bad">{failure.message}</Callout></div>}
              {quoteError && <div className="pb-3"><Callout tone="bad">{quoteError.message}</Callout></div>}
              {plan.status === 'on_request' && <div className="pb-3"><Callout tone="warn">{at('onRequestNote', LOCALE)}</Callout></div>}
              <PriceRows quote={quote} period={choice.period} />
              <div className="pt-3">
                <Checkbox label={at('acceptOffer', LOCALE)} checked={terms} onChange={(e) => { setTerms(e.target.checked); setTermsError(false); }} />
                {termsError && <p role="alert" className="text-sm font-medium text-bad-ink">{at('acceptOfferRequired', LOCALE)}</p>}
              </div>
              <div className="flex items-center justify-between gap-3 pt-3">
                <FooterTotal quote={quote} loading={loading} />
                <Button onClick={order} disabled={!ready || restricted}>{busy ? at('placingOrder', LOCALE) : at('goToPayment', LOCALE)}</Button>
              </div>
            </Panel>
          </Section>
        </div>
      )}
    </PageBody>
  );
}
