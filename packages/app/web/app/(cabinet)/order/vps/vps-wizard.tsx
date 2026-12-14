'use client';
/**
 * Мастер «Новый VPS»: «Тариф» → «Дата-центр и ОС» → «Срок и дополнения» → «Проверка» (spec ordering → Order wizard).
 * Выбор и шаг — в адресе; итог в нижней панели — ответ сервера; ошибка оформления — на шаге своего поля.
 */
import { useState } from 'react';
import { Breadcrumbs, Callout, Checkbox, DataRow, EmptyState, Field, Input, Money, OrderProgress, PageBody, PageHeader, Panel, RadioCardGroup, Section, WizardFooter } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../../_lib/api';
import { useRestricted } from '../../../_lib/account';
import type { Catalog } from '../../../_lib/catalog';
import { useMapRegions } from '../../../_lib/regions-context';
import {
  AddonsPicker, FooterTotal, HOSTNAME, PeriodPicker, PlacePicker, PriceRows, placeDefaults, placeReady, specsText,
  useCheckout, useOrderChoice, usePlan, useQuote, type CheckoutFailure, type OrderChoice,
} from '../../../_lib/order';

const STEPS = ['stepPlan', 'stepPlace', 'stepPeriod', 'stepReview'] as const;

export function VpsWizard({ catalog }: { catalog: Catalog | null }) {
  const { choice, update } = useOrderChoice('vps');
  const regions = useMapRegions();
  const plan = usePlan(catalog, choice.plan, 'vps');
  const { quote, loading, error: quoteError, refresh } = useQuote(plan?.id ?? '', choice.period, choice.addons);
  const { submit, busy } = useCheckout('vps');
  const restricted = useRestricted();
  const [failure, setFailure] = useState<CheckoutFailure | null>(null);
  const [terms, setTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);

  const plans = catalog?.plans.filter((p) => p.kind === 'vps') ?? [];
  // Тариф из адреса сняли с продажи — назад на «Тариф» с сообщением.
  const planGone = !!choice.plan && !plan;
  const step = plan ? choice.step : 1;
  const change = (patch: Partial<OrderChoice>) => { setFailure(null); update(patch); };
  const go = (n: number) => { setFailure(null); update({ step: n }, 'push'); };

  const ready = step === 1 ? !!plan : step === 2 ? placeReady(plan, regions, choice) : step === 3 ? true : !!quote && !busy;
  const errorOn = (n: number) => (failure?.step === n ? failure.message : undefined);
  const planMessage = errorOn(1) ?? (planGone || quoteError?.code === 'plan_unavailable' ? at('planUnavailableText', LOCALE) : undefined);

  async function next() {
    if (step < 4) return go(step + 1);
    if (!terms) return setTermsError(true);
    const f = await submit(choice, quote!.total);
    if (!f) return;
    setFailure(f);
    if (f.code === 'price_changed') refresh();
    if (f.step !== 4) update({ step: f.step }, 'push');
  }

  const header = (
    <>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('newServer', LOCALE), href: '/order' }, { label: at('newVps', LOCALE) }]} />
      <PageHeader title={at('newVps', LOCALE)} />
    </>
  );
  if (!catalog) return <PageBody>{header}<Callout tone="bad">{at('catalogLoadFailed', LOCALE)}</Callout></PageBody>;

  return (
    <PageBody footer={
      <WizardFooter step={step} total={4} onBack={() => go(step - 1)} onNext={next} nextDisabled={!ready || (step === 4 && restricted)}
        nextLabel={step === 4 ? (busy ? at('placingOrder', LOCALE) : at('goToPayment', LOCALE)) : undefined}
        aside={plan ? <FooterTotal quote={quote} loading={loading} /> : undefined} />
    }>
      {header}
      <OrderProgress steps={STEPS.map((s) => at(s, LOCALE))} current={step - 1} />

      {step === 1 && (
        <Section title={at('stepPlan', LOCALE)}>
          <Panel>
            {planMessage && <Callout tone="bad">{planMessage}</Callout>}
            {plans.length === 0
              ? <EmptyState title={at('plansSoon', LOCALE)}>{at('plansSoonText', LOCALE)}</EmptyState>
              : <RadioCardGroup label={at('stepPlan', LOCALE)} value={plan?.id ?? ''}
                  onValueChange={(id) => { const p = plans.find((x) => x.id === id)!; change({ plan: id, ...placeDefaults(p, catalog, regions, choice) }); }}
                  items={plans.map((p) => ({
                    value: p.id, label: p.name,
                    description: <>{specsText(p)}{p.status === 'on_request' && <span className="mt-1 block text-warn-ink">{at('onRequestNote', LOCALE)}</span>}</>,
                    aside: <><Money dirams={p.priceMonthly} locale={LOCALE} /><span className="text-sm font-normal text-muted">{at('perMonth', LOCALE)}</span></>,
                  }))} />}
          </Panel>
        </Section>
      )}

      {step === 2 && plan && (
        <Section title={at('stepPlace', LOCALE)}>
          <Panel className="gap-5">
            <PlacePicker plan={plan} catalog={catalog} regions={regions} choice={choice} update={change}
              regionError={failure?.step === 2 && failure.code === 'region_unavailable' ? failure.message : undefined}
              osError={failure?.step === 2 && failure.code === 'os_unavailable' ? failure.message : undefined} />
            <Field label={at('hostname', LOCALE)} hint={at('hostnameHint', LOCALE)}
              error={!HOSTNAME.test(choice.name) && choice.name ? at('hostnameInvalid', LOCALE) : failure?.step === 2 && failure.code === 'validation_failed' ? failure.message : undefined}>
              <Input value={choice.name} maxLength={63} autoComplete="off" spellCheck={false} onChange={(e) => change({ name: e.target.value.toLowerCase() })} />
            </Field>
          </Panel>
        </Section>
      )}

      {step === 3 && plan && (
        <Section title={at('stepPeriod', LOCALE)}>
          <Panel className="gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-md font-semibold text-ink">{at('period', LOCALE)}</span>
              <PeriodPicker catalog={catalog} choice={choice} update={change} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-md font-semibold text-ink">{at('addons', LOCALE)}</span>
              <AddonsPicker catalog={catalog} choice={choice} update={change} error={errorOn(3)} />
            </div>
          </Panel>
        </Section>
      )}

      {step === 4 && plan && (
        <Section title={at('stepReview', LOCALE)}>
          <Panel className="gap-0">
            {failure?.step === 4 && <div className="pb-3"><Callout tone="bad">{failure.message}</Callout></div>}
            {quoteError && quoteError.code !== 'plan_unavailable' && <div className="pb-3"><Callout tone="bad">{quoteError.message}</Callout></div>}
            <DataRow label={at('stepPlan', LOCALE)}>{plan.name} <span className="block text-sm font-normal text-muted">{specsText(plan)}</span></DataRow>
            {plan.status === 'on_request' && <DataRow label=" ">{at('onRequestNote', LOCALE)}</DataRow>}
            <DataRow label={at('dataCenter', LOCALE)}>{regions?.find((r) => r.id === choice.region)?.name ?? choice.region}</DataRow>
            <DataRow label={at('os', LOCALE)}>{catalog.os.find((o) => o.id === choice.os)?.name ?? choice.os}</DataRow>
            <DataRow label={at('hostname', LOCALE)}>{choice.name}</DataRow>
            {choice.addons.length > 0 && <DataRow label={at('addons', LOCALE)}>{choice.addons.map((id) => catalog.addons.find((a) => a.id === id)?.name).filter(Boolean).join(', ')}</DataRow>}
            <PriceRows quote={quote} period={choice.period} />
            <div className="pt-3">
              <Checkbox label={at('acceptOffer', LOCALE)} checked={terms} onChange={(e) => { setTerms(e.target.checked); setTermsError(false); }} />
              {termsError && <p role="alert" className="text-sm font-medium text-bad-ink">{at('acceptOfferRequired', LOCALE)}</p>}
            </div>
          </Panel>
        </Section>
      )}
    </PageBody>
  );
}
