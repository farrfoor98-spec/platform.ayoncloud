'use client';
/**
 * «Тарифы и цены» по артборду F-AdminTariffs (change add-catalog-admin, spec catalog).
 * Видят все сотрудники; кнопки изменения — только администратор. Цены вводятся в сомони, хранятся в дирамах.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Button, Callout, EmptyState, Field, Input, Money, PageBody, PageHeader, Panel, Section, SegmentedControl, StatusPill, Table, Tabs, Td, Th, Tr,
} from '@ayon/ui';
import { at, productKindLabel } from '@ayon/dictionary';
import type { ProductKind } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';
import { PlanDialog, type Plan } from './plan-dialog';
import { AddonsTab, OsTab } from './os-addons';

const loadPlans = () => ayon('GET /v1/admin/catalog/plans', {});
const KINDS: ProductKind[] = ['vps', 'dedicated', 'domain'];

export default function CatalogPage() {
  const me = useMe();
  const isAdmin = me.role === 'admin';
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => loadPlans().then(setPlans, () => setError(at('catalogLoadFailed', LOCALE))), []);
  useEffect(() => { void reload(); }, [reload]);

  return (
    <PageBody>
      <PageHeader title={at('catalogTitle', LOCALE)} subtitle={at('catalogLead', LOCALE)} />
      {error && <Callout tone="bad">{error}</Callout>}
      <Tabs label={at('catalogTitle', LOCALE)} items={[
        { value: 'plans', label: at('plansTab', LOCALE), content: <PlansTab plans={plans} isAdmin={isAdmin} reload={reload} /> },
        { value: 'os', label: at('osTab', LOCALE), content: <OsTab isAdmin={isAdmin} /> },
        { value: 'addons', label: at('addonsTab', LOCALE), content: <AddonsTab isAdmin={isAdmin} /> },
      ]} />
    </PageBody>
  );
}

function PlansTab({ plans, isAdmin, reload }: { plans: Plan[] | null; isAdmin: boolean; reload: () => Promise<unknown> }) {
  const [kind, setKind] = useState<'all' | ProductKind>('all');
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const shown = plans?.filter((p) => kind === 'all' || p.kind === kind) ?? null;
  return (
    <div className="flex flex-col gap-4">
      <Section>
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 pb-3 pt-2">
        <SegmentedControl label={at('planKind', LOCALE)} value={kind} onValueChange={(v) => setKind(v as typeof kind)}
          items={[{ value: 'all', label: at('allKinds', LOCALE) }, ...KINDS.map((k) => ({ value: k, label: productKindLabel[k][LOCALE] }))]} />
        {isAdmin && <Button onClick={() => setEditing('new')}>{at('newPlan', LOCALE)}</Button>}
      </div>
      {plans === null && <PlansSkeleton />}
      {shown && shown.length === 0 && <Panel><EmptyState title={at('plansEmpty', LOCALE)} /></Panel>}
      {shown && shown.length > 0 && (
        <Table minWidth={960}>
          <thead><Tr>
            <Th>{at('planName', LOCALE)}</Th><Th>{at('planKind', LOCALE)}</Th><Th>{at('planConfig', LOCALE)}</Th>
            <Th>{at('planPrice', LOCALE)}</Th><Th>{at('planStatus', LOCALE)}</Th><Th>{at('planActive', LOCALE)}</Th>{isAdmin && <Th>{at('actions', LOCALE)}</Th>}
          </Tr></thead>
          <tbody>
            {shown.map((p) => (
              <Tr key={p.id}>
                <Td className="font-semibold text-ink">{p.name}<div className="text-xs font-normal text-muted">{p.code}</div></Td>
                <Td>{productKindLabel[p.kind][LOCALE]}</Td>
                <Td>{configText(p)}</Td>
                <Td><Money dirams={p.priceMonthly} locale={LOCALE} />{at(p.kind === 'domain' ? 'perYear' : 'perMonth', LOCALE)}</Td>
                <Td><StatusPill kind="plan" status={p.status} locale={LOCALE} /></Td>
                <Td>{p.activeServices}</Td>
                {isAdmin && <Td><Button size="sm" variant="ghost" onClick={() => setEditing(p)}>{at('edit', LOCALE)}</Button></Td>}
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      </Section>
      <Discounts isAdmin={isAdmin} />
      {isAdmin && editing && (
        <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />
      )}
    </div>
  );
}

/** Скелет строк, пока каталог грузится. */
function PlansSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-subtle" />)}
    </div>
  );
}

/** «2 CPU · 4 ГБ · 80 ГБ», «Xeon · 64 ГБ · 2 × 960 ГБ NVMe», «.tj». */
export function configText(p: Pick<Plan, 'kind' | 'specs'>): string {
  const gb = at('gb', LOCALE);
  const s = p.specs;
  if (p.kind === 'domain') return s.tld ?? '';
  if (p.kind === 'vps') return `${s.cpu} CPU · ${s.ramGb} ${gb} · ${s.diskGb} ${gb}`;
  const groups = new Map<string, number>();
  for (const d of s.disks ?? []) groups.set(`${d.sizeGb} ${gb} ${d.type.toUpperCase()}`, (groups.get(`${d.sizeGb} ${gb} ${d.type.toUpperCase()}`) ?? 0) + 1);
  const disks = [...groups].map(([k, n]) => (n > 1 ? `${n} × ${k}` : k)).join(', ');
  return `${s.cpuModel} · ${s.ramGb} ${gb} · ${disks}`;
}

const PERIODS = [3, 6, 12] as const;

/** Скидки за срок 3/6/12 месяцев, 0–50%. */
function Discounts({ isAdmin }: { isAdmin: boolean }) {
  const [v, setV] = useState<Record<number, string> | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    ayon('GET /v1/admin/catalog/discounts', {}).then(
      (list) => setV(Object.fromEntries(PERIODS.map((m) => [m, String(list.find((d) => d.months === m)?.percent ?? 0)]))),
      () => setMsg({ tone: 'bad', text: at('catalogLoadFailed', LOCALE) }),
    );
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true); setFields({}); setMsg(null);
    try {
      await ayon('PUT /v1/admin/catalog/discounts', { body: { discounts: PERIODS.map((months) => ({ months, percent: Number(v[months]) })) } });
      setMsg({ tone: 'ok', text: at('discountsSaved', LOCALE) });
    } catch (err) {
      const f = formError(err);
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setMsg({ tone: 'bad', text: at('saveFailed', LOCALE) });
    } finally { setBusy(false); }
  }
  return (
    <Section title={at('discountsTitle', LOCALE)} description={at('discountsLead', LOCALE)}>
      <Panel>
      {msg && <Callout tone={msg.tone}>{msg.text}</Callout>}
      {v && (
        <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-4">
          {PERIODS.map((m, i) => (
            <Field key={m} label={`${at('months', LOCALE, { n: String(m) })}, %`} error={fields[`discounts.${i}.percent`]} className="w-32">
              <Input inputMode="numeric" value={v[m]} disabled={!isAdmin} onChange={(e) => setV({ ...v, [m]: e.target.value })} />
            </Field>
          ))}
          {isAdmin && <Button type="submit" loading={busy}>{at('save', LOCALE)}</Button>}
        </form>
      )}
      </Panel>
    </Section>
  );
}
