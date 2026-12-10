'use client';
/**
 * Общее для мастера «Новый VPS» и страницы выделенного сервера (change add-vps-ordering, spec ordering):
 * выбор в адресе страницы, серверный расчёт цены, оформление и разбор ошибок по шагам.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DataRow, Money, RadioCardGroup, SegmentedControl, StatusPill, Switch, formatMoney, type MapRegion } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
/** Ответ POST /v1/orders/quote (QuoteDto в @ayon/schema): целые дирамы. */
export interface QuoteDto { full: number; discount: number; total: number; renewPrice: number; discountPercent: number }
import { LOCALE, ayon, formError } from './api';
import type { Catalog, CatalogPlan } from './catalog';

export const PERIODS = [1, 3, 6, 12] as const;
export type Period = (typeof PERIODS)[number];
export const HOSTNAME = /^[a-z0-9-]{1,63}$/;

/** Выбор заказа: всё хранится в адресе (?plan=…&period=3), чтобы «Назад» и обновление страницы его не теряли. */
export interface OrderChoice { step: number; plan: string; region: string; os: string; name: string; period: Period; addons: string[] }

const KEYS = ['step', 'plan', 'region', 'os', 'name', 'period', 'addons'] as const;

/** Последний выбор на странице: «Назад» браузера возвращает адрес прежнего шага без выбора, сделанного позже. */
function stored(path: string): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try { return JSON.parse(sessionStorage.getItem(`order:${path}`) ?? '{}') as Record<string, string>; } catch { return {}; }
}

export function useOrderChoice(namePrefix: 'vps' | 'ded') {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const saved = stored(path);
  const get = (k: (typeof KEYS)[number]) => sp.get(k) ?? (k === 'step' ? null : saved[k] ?? null);
  const period = Number(get('period'));
  const choice: OrderChoice = {
    step: Math.min(4, Math.max(1, Number(get('step')) || 1)),
    plan: get('plan') ?? '',
    region: get('region') ?? '',
    os: get('os') ?? '',
    name: get('name') ?? '',
    period: (PERIODS as readonly number[]).includes(period) ? (period as Period) : 1,
    addons: (get('addons') ?? '').split(',').filter(Boolean),
  };
  const pending = useRef<string | null>(null);
  useEffect(() => { pending.current = null; }, [sp]);
  /** push — новый шаг попадает в историю браузера; replace — правка выбора на том же шаге. */
  const update = useCallback((patch: Partial<OrderChoice>, mode: 'push' | 'replace' = 'replace') => {
    // От ещё не применённого адреса: два быстрых изменения подряд не затирают друг друга.
    const q = new URLSearchParams(pending.current ?? sp.toString());
    const keep = stored(path);
    for (const k of KEYS) if (k !== 'step' && !q.has(k) && keep[k]) q.set(k, keep[k]);
    for (const [k, v] of Object.entries(patch)) {
      const s = Array.isArray(v) ? v.join(',') : String(v ?? '');
      if (s) q.set(k, s); else q.delete(k);
    }
    pending.current = q.toString();
    sessionStorage.setItem(`order:${path}`, JSON.stringify(Object.fromEntries([...q].filter(([k]) => k !== 'step'))));
    router[mode](`${path}?${q.toString()}`, { scroll: mode === 'push' });
  }, [router, path, sp]);
  // Имя сервера по умолчанию — один раз, сразу в адрес.
  useEffect(() => {
    if (!get('name')) update({ name: `${namePrefix}-${String(Math.floor(1000 + Math.random() * 9000))}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, update, namePrefix]);
  return { choice, update };
}

/** Цена только с сервера: задержка 250 мс, прежний запрос отменяется; пока считается — показан прежний итог. */
export function useQuote(planId: string, periodMonths: Period, addonIds: string[]) {
  const [quote, setQuote] = useState<QuoteDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  const key = `${planId}|${periodMonths}|${addonIds.join(',')}`;
  useEffect(() => {
    if (!planId) { setQuote(null); return; }
    const ctl = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        setQuote(await ayon('POST /v1/orders/quote', { body: { planId, periodMonths, addonIds } }, { signal: ctl.signal }));
        setError(null);
      } catch (e) {
        if (ctl.signal.aborted) return;
        const f = formError(e);
        setError({ code: f.code, message: f.code === 'unknown' ? at('priceFailed', LOCALE) : f.message });
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { quote, loading, error, refresh };
}

/** Шаг мастера, к которому относится ошибка оформления (details.field). */
const FIELD_STEP: Record<string, number> = { planId: 1, regionId: 2, osTemplateId: 2, hostname: 2, addonIds: 3 };

export interface CheckoutFailure { step: number; message: string; code: string }

export function checkoutFailure(e: unknown): CheckoutFailure {
  const f = formError(e);
  const info = (e as { body?: { details?: { field?: string; total?: number } } }).body?.details;
  const field = info?.field ?? Object.keys(f.fields)[0];
  const message = f.code === 'price_changed' && typeof info?.total === 'number'
    ? authError('price_changed', LOCALE, { total: formatMoney(info.total, LOCALE, { withUnit: false }) })
    : f.code === 'validation_failed' && field ? f.fields[field] ?? f.message : f.message;
  return { step: field ? FIELD_STEP[field] ?? 4 : 4, message, code: f.code };
}

/** «Оплатить до 13.12.2026». */
export function dueText(iso: string): string {
  const d = new Date(iso);
  const s = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Dushanbe' }).format(d);
  return at('payUntil', LOCALE, { date: s });
}

/** Оформление и переход на «Заказ оформлен». */
export function useCheckout(kind: 'vps' | 'dedicated') {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const submit = useCallback(async (c: OrderChoice, expectedTotal: number): Promise<CheckoutFailure | null> => {
    setBusy(true);
    try {
      const r = await ayon(kind === 'vps' ? 'POST /v1/orders/vps' : 'POST /v1/orders/dedicated', {
        body: { planId: c.plan, regionId: c.region, osTemplateId: c.os, periodMonths: c.period, hostname: c.name, addonIds: c.addons, expectedTotal, acceptTerms: true },
      });
      const q = new URLSearchParams({ order: String(r.number), invoice: r.invoice.label, invoiceId: r.invoice.id, total: String(r.invoice.total), due: r.invoice.dueAt });
      if (r.invoice.paidFromBalance) q.set('paid', '1');
      sessionStorage.removeItem(`order:${window.location.pathname}`);
      router.push(`/order/placed?${q.toString()}`);
      return null;
    } catch (e) {
      setBusy(false);
      return checkoutFailure(e);
    }
  }, [kind, router]);
  return { submit, busy };
}

const discountOf = (catalog: Catalog, months: number) => catalog.discounts.find((d) => d.months === months)?.percent ?? 0;

/** Дата-центр (только регионы тарифа; не работающие — недоступны) и образ ОС. */
export function PlacePicker({ plan, catalog, regions, choice, update, regionError, osError }: {
  plan: CatalogPlan; catalog: Catalog; regions: MapRegion[] | null; choice: OrderChoice; update: (p: Partial<OrderChoice>) => void; regionError?: string; osError?: string;
}) {
  const planRegions = (regions ?? []).filter((r) => plan.regionIds.includes(r.id));
  const osList = catalog.os.filter((o) => plan.osIds.includes(o.id));
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-md font-semibold text-ink">{at('dataCenter', LOCALE)}</legend>
        <RadioCardGroup label={at('dataCenter', LOCALE)} value={choice.region} onValueChange={(region) => update({ region })}
          items={planRegions.map((r) => ({
            value: r.id, label: r.name, disabled: r.status !== 'live',
            description: r.status === 'live' ? undefined : <span className="flex flex-col items-start gap-1"><StatusPill kind="region" status={r.status} locale={LOCALE} />{r.note ?? at('regionNotLive', LOCALE)}</span>,
          }))} />
        {regionError && <p role="alert" className="text-sm font-medium text-bad-ink">{regionError}</p>}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-md font-semibold text-ink">{at('os', LOCALE)}</legend>
        <RadioCardGroup label={at('os', LOCALE)} value={choice.os} onValueChange={(os) => update({ os })} items={osList.map((o) => ({ value: o.id, label: o.name }))} />
        {osError && <p role="alert" className="text-sm font-medium text-bad-ink">{osError}</p>}
      </fieldset>
    </div>
  );
}

export function PeriodPicker({ catalog, choice, update }: { catalog: Catalog; choice: OrderChoice; update: (p: Partial<OrderChoice>) => void }) {
  return (
    <SegmentedControl label={at('period', LOCALE)} value={String(choice.period)} onValueChange={(v) => update({ period: Number(v) as Period })}
      items={PERIODS.map((m) => {
        const pct = discountOf(catalog, m);
        return { value: String(m), label: <>{at('months', LOCALE, { n: String(m) })}{pct > 0 && <span className="ml-1.5 opacity-80">{at('discountBadge', LOCALE, { n: String(pct) })}</span>}</> };
      })} />
  );
}

export function AddonsPicker({ catalog, choice, update, error }: { catalog: Catalog; choice: OrderChoice; update: (p: Partial<OrderChoice>) => void; error?: string }) {
  if (!catalog.addons.length) return <p className="text-base text-muted">{at('noAddons', LOCALE)}</p>;
  return (
    <div className="flex flex-col">
      {catalog.addons.map((a) => (
        <Switch key={a.id} checked={choice.addons.includes(a.id)}
          onCheckedChange={(on) => update({ addons: on ? [...choice.addons, a.id] : choice.addons.filter((x) => x !== a.id) })}
          label={<>{a.name} <span className="text-muted">· <Money dirams={a.priceMonthly} locale={LOCALE} />{at('perMonth', LOCALE)}</span></>} />
      ))}
      {error && <p role="alert" className="text-sm font-medium text-bad-ink">{error}</p>}
    </div>
  );
}

/** Строки цены из ответа quote: полная, скидка, к оплате, продление. */
export function PriceRows({ quote, period }: { quote: QuoteDto | null; period: Period }) {
  if (!quote) return null;
  return (
    <>
      <DataRow label={<>{at('fullPrice', LOCALE)} <span className="text-muted">{at('forMonths', LOCALE, { n: String(period) })}</span></>}><Money dirams={quote.full} locale={LOCALE} /></DataRow>
      {quote.discount > 0 && <DataRow label={`${at('discount', LOCALE)} ${quote.discountPercent}%`}><Money dirams={-quote.discount} locale={LOCALE} /></DataRow>}
      <DataRow label={at('total', LOCALE)}><Money dirams={quote.total} locale={LOCALE} size="lg" /></DataRow>
      <DataRow label={at('renewal', LOCALE)}>{at('renewalValue', LOCALE, { sum: formatMoney(quote.renewPrice, LOCALE, { withUnit: false }) })}</DataRow>
    </>
  );
}

/** Итог в нижней панели: последний ответ сервера; во время пересчёта — прежний итог и подпись. */
export function FooterTotal({ quote, loading }: { quote: QuoteDto | null; loading: boolean }) {
  return (
    <span className="flex items-baseline gap-2 text-sm text-muted" aria-live="polite">
      {loading && quote && <span className="sr-only">{at('priceUpdating', LOCALE)}</span>}
      {quote ? <Money dirams={quote.total} locale={LOCALE} className="text-md font-semibold text-ink" /> : '—'}
    </span>
  );
}

export function usePlan(catalog: Catalog | null, id: string, kind: 'vps' | 'dedicated') {
  return useMemo(() => catalog?.plans.find((p) => p.id === id && p.kind === kind) ?? null, [catalog, id, kind]);
}

const DISK = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' } as const;

/** «2 vCPU · 4 ГБ RAM · 80 ГБ NVMe» / «Xeon E-2236 · 64 ГБ RAM · 2 × 960 ГБ NVMe». */
export function specsText(plan: CatalogPlan): string {
  const s = plan.specs;
  const gb = at('gb', LOCALE);
  if (plan.kind === 'dedicated') {
    const disks = (s.disks ?? []).map((d) => `${d.sizeGb} ${gb} ${DISK[d.type]}`);
    const grouped = [...new Set(disks)].map((d) => { const n = disks.filter((x) => x === d).length; return n > 1 ? `${n} × ${d}` : d; });
    return [s.cpuModel, s.ramGb && `${s.ramGb} ${gb} RAM`, ...grouped].filter(Boolean).join(' · ');
  }
  return [s.cpu && `${s.cpu} vCPU`, s.ramGb && `${s.ramGb} ${gb} RAM`, s.diskGb && `${s.diskGb} ${gb} NVMe`].filter(Boolean).join(' · ');
}

/** Первый работающий регион тарифа и первый образ — при выборе тарифа, если прежний выбор к нему не подходит. */
export function placeDefaults(plan: CatalogPlan, catalog: Catalog, regions: MapRegion[] | null, c: OrderChoice): Partial<OrderChoice> {
  const live = (regions ?? []).filter((r) => r.status === 'live' && plan.regionIds.includes(r.id)).map((r) => r.id);
  const os = catalog.os.filter((o) => plan.osIds.includes(o.id)).map((o) => o.id);
  return { region: live.includes(c.region) ? c.region : live[0] ?? '', os: os.includes(c.os) ? c.os : os[0] ?? '' };
}

export function placeReady(plan: CatalogPlan | null, regions: MapRegion[] | null, c: OrderChoice): boolean {
  const region = regions?.find((r) => r.id === c.region);
  return !!plan && !!region && region.status === 'live' && plan.regionIds.includes(c.region) && plan.osIds.includes(c.os) && HOSTNAME.test(c.name);
}
