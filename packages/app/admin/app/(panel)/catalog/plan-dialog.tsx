'use client';
/**
 * Диалог создания и правки тарифа (change add-catalog-admin): поля по типу, статус, регионы и ОС (не для домена).
 * Удалить можно только тариф без заказов и услуг (canDelete), иначе — подсказка «Можно только снять с продажи».
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, Checkbox, Dialog, Field, Input, SegmentedControl, Select } from '@ayon/ui';
import { at, diskTypeLabel, planStatusLabel, productKindLabel } from '@ayon/dictionary';
import type { DiskType, PlanStatus, ProductKind } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';

export type Plan = Awaited<ReturnType<typeof loadPlans>>[number];
const loadPlans = () => ayon('GET /v1/admin/catalog/plans', {});
type Region = Awaited<ReturnType<typeof loadRegions>>[number];
const loadRegions = () => ayon('GET /v1/admin/regions', {});
type Os = Awaited<ReturnType<typeof loadOs>>[number];
const loadOs = () => ayon('GET /v1/admin/catalog/os', {});

const KINDS: ProductKind[] = ['vps', 'dedicated', 'domain'];
const STATUSES: PlanStatus[] = ['on_sale', 'on_request', 'withdrawn'];
const DISK_TYPES: DiskType[] = ['nvme', 'ssd', 'hdd'];

/** Сомони из формы → дирамы; пусто или не число → NaN (поле получит ошибку схемы). */
const toDirams = (s: string) => (s.trim() === '' ? NaN : Math.round(Number(s.replace(',', '.')) * 100));
const toSomoni = (d?: number) => (d === undefined ? '' : String(d / 100));
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

interface Form {
  kind: ProductKind; code: string; name: string; status: PlanStatus; price: string; provisioner: string;
  cpu: string; ramGb: string; diskGb: string; cpuModel: string; disks: { type: DiskType; sizeGb: string }[];
  tld: string; renew: string; regionIds: string[]; osIds: string[];
}

function initial(p: Plan | null): Form {
  const s = p?.specs ?? {};
  return {
    kind: p?.kind ?? 'vps', code: p?.code ?? '', name: p?.name ?? '', status: p?.status ?? 'on_sale', price: toSomoni(p?.priceMonthly),
    provisioner: p?.provisioner ?? 'manual', cpu: String(s.cpu ?? ''), ramGb: String(s.ramGb ?? ''), diskGb: String(s.diskGb ?? ''),
    cpuModel: s.cpuModel ?? '', disks: (s.disks ?? [{ type: 'nvme', sizeGb: 0 }]).map((d) => ({ type: d.type, sizeGb: d.sizeGb ? String(d.sizeGb) : '' })),
    tld: s.tld ?? '', renew: toSomoni(s.renewPrice), regionIds: p?.regionIds ?? [], osIds: p?.osIds ?? [],
  };
}

function body(f: Form) {
  const common = { code: f.code.trim(), name: f.name, status: f.status, priceMonthly: toDirams(f.price), provisioner: f.provisioner };
  if (f.kind === 'domain') return { kind: 'domain' as const, ...common, specs: { tld: f.tld.trim(), renewPrice: toDirams(f.renew) } };
  if (f.kind === 'vps') return { kind: 'vps' as const, ...common, regionIds: f.regionIds, specs: { cpu: num(f.cpu), ramGb: num(f.ramGb), diskGb: num(f.diskGb) } };
  return {
    kind: 'dedicated' as const, ...common, regionIds: f.regionIds,
    specs: { cpuModel: f.cpuModel, ramGb: num(f.ramGb), disks: f.disks.map((d) => ({ type: d.type, sizeGb: num(d.sizeGb) })) },
  };
}

export function PlanDialog({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [f, setF] = useState<Form>(() => initial(plan));
  const [regions, setRegions] = useState<Region[]>([]);
  const [os, setOs] = useState<Os[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    loadRegions().then(setRegions, () => undefined);
    loadOs().then(setOs, () => undefined);
  }, []);
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      const saved = plan
        ? await ayon('PATCH /v1/admin/catalog/plans/:id', { params: { id: plan.id }, body: body(f) })
        : await ayon('POST /v1/admin/catalog/plans', { body: body(f) });
      if (f.kind !== 'domain' && plan && [...f.osIds].sort().join() !== [...saved.osIds].sort().join()) {
        await ayon('PUT /v1/admin/catalog/plans/:id/os', { params: { id: saved.id }, body: { osIds: f.osIds } });
      }
      await onSaved();
    } catch (err) {
      const x = formError(err);
      setFields(x.fields);
      if (!Object.keys(x.fields).length) setError(x.status === 403 ? x.message : at('saveFailed', LOCALE));
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!plan) return;
    setBusy(true); setError('');
    try {
      await ayon('DELETE /v1/admin/catalog/plans/:id', { params: { id: plan.id } });
      await onSaved();
    } catch (err) { setError(formError(err).message); setConfirmDelete(false); } finally { setBusy(false); }
  }

  const priceLabel = f.kind === 'domain' ? 'priceRegister' : 'priceMonthly';
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={plan ? at('editPlan', LOCALE, { name: plan.name }) : at('newPlan', LOCALE)}>
      <form onSubmit={submit} noValidate className="flex max-h-96 flex-col gap-4 overflow-y-auto pr-1">
        {error && <Callout tone="bad">{error}</Callout>}
        {!plan && (
          <SegmentedControl label={at('planKind', LOCALE)} value={f.kind} onValueChange={(v) => set({ kind: v as ProductKind })}
            items={KINDS.map((k) => ({ value: k, label: productKindLabel[k][LOCALE] }))} />
        )}
        <Field label={at('title', LOCALE)} error={fields.name}><Input value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={at('code', LOCALE)} hint={at('codeHint', LOCALE)} error={fields.code}><Input value={f.code} onChange={(e) => set({ code: e.target.value })} /></Field>
        <SegmentedControl label={at('planStatus', LOCALE)} value={f.status} onValueChange={(v) => set({ status: v as PlanStatus })}
          items={STATUSES.map((s) => ({ value: s, label: planStatusLabel[s][LOCALE] }))} />

        {f.kind === 'vps' && (<>
          <Field label={at('cpu', LOCALE)} error={fields['specs.cpu']}><Input inputMode="numeric" value={f.cpu} onChange={(e) => set({ cpu: e.target.value })} /></Field>
          <Field label={at('ramGb', LOCALE)} error={fields['specs.ramGb']}><Input inputMode="numeric" value={f.ramGb} onChange={(e) => set({ ramGb: e.target.value })} /></Field>
          <Field label={at('diskGb', LOCALE)} error={fields['specs.diskGb']}><Input inputMode="numeric" value={f.diskGb} onChange={(e) => set({ diskGb: e.target.value })} /></Field>
        </>)}
        {f.kind === 'dedicated' && (<>
          <Field label={at('cpuModel', LOCALE)} error={fields['specs.cpuModel']}><Input value={f.cpuModel} onChange={(e) => set({ cpuModel: e.target.value })} /></Field>
          <Field label={at('ramGb', LOCALE)} error={fields['specs.ramGb']}><Input inputMode="numeric" value={f.ramGb} onChange={(e) => set({ ramGb: e.target.value })} /></Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-semibold text-ink">{at('disks', LOCALE)}</legend>
            {fields['specs.disks'] && <p className="text-sm text-bad-ink">{fields['specs.disks']}</p>}
            {f.disks.map((d, i) => (
              <div key={i} className="flex items-end gap-2">
                <Field label={at('planKind', LOCALE)} className="w-28">
                  <Select value={d.type} onChange={(e) => set({ disks: f.disks.map((x, j) => (j === i ? { ...x, type: e.target.value as DiskType } : x)) })}>
                    {DISK_TYPES.map((t) => <option key={t} value={t}>{diskTypeLabel[t][LOCALE]}</option>)}
                  </Select>
                </Field>
                <Field label={at('diskGb', LOCALE)} error={fields[`specs.disks.${i}.sizeGb`]} className="flex-1">
                  <Input inputMode="numeric" value={d.sizeGb} onChange={(e) => set({ disks: f.disks.map((x, j) => (j === i ? { ...x, sizeGb: e.target.value } : x)) })} />
                </Field>
                {f.disks.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => set({ disks: f.disks.filter((_, j) => j !== i) })}>{at('removeDisk', LOCALE)}</Button>}
              </div>
            ))}
            {f.disks.length < 24 && <Button type="button" size="sm" variant="secondary" onClick={() => set({ disks: [...f.disks, { type: 'nvme', sizeGb: '' }] })}>{at('addDisk', LOCALE)}</Button>}
          </fieldset>
        </>)}
        {f.kind === 'domain' && (
          <Field label={at('tld', LOCALE)} error={fields['specs.tld']}><Input value={f.tld} placeholder=".tj" onChange={(e) => set({ tld: e.target.value })} /></Field>
        )}

        <Field label={at(priceLabel, LOCALE)} error={fields.priceMonthly}><Input inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} /></Field>
        {f.kind === 'domain' && (
          <Field label={at('priceRenew', LOCALE)} error={fields['specs.renewPrice']}><Input inputMode="decimal" value={f.renew} onChange={(e) => set({ renew: e.target.value })} /></Field>
        )}
        <Field label={at('provisioner', LOCALE)} error={fields.provisioner}><Input value={f.provisioner} onChange={(e) => set({ provisioner: e.target.value })} /></Field>

        {f.kind !== 'domain' && (<>
          <fieldset className="flex flex-col">
            <legend className="text-sm font-semibold text-ink">{at('regionsField', LOCALE)}</legend>
            {fields.regionIds && <p className="text-sm text-bad-ink">{fields.regionIds}</p>}
            {regions.map((r) => <Checkbox key={r.id} label={r.name} checked={f.regionIds.includes(r.id)} onChange={() => set({ regionIds: toggle(f.regionIds, r.id) })} />)}
          </fieldset>
          {plan && (
            <fieldset className="flex flex-col">
              <legend className="text-sm font-semibold text-ink">{at('osField', LOCALE)}</legend>
              {os.map((o) => <Checkbox key={o.id} label={o.name} checked={f.osIds.includes(o.id)} onChange={() => set({ osIds: toggle(f.osIds, o.id) })} />)}
            </fieldset>
          )}
        </>)}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {plan && (plan.canDelete
            ? (confirmDelete
              ? <div className="flex flex-col gap-2"><p className="text-sm text-body">{at('deletePlanText', LOCALE)}</p>
                  <Button type="button" variant="danger" loading={busy} onClick={remove}>{at('deletePlanTitle', LOCALE, { name: plan.name })}</Button></div>
              : <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>{at('delete', LOCALE)}</Button>)
            : <p className="text-sm text-muted">{at('onlyWithdraw', LOCALE)}</p>)}
          <Button type="submit" loading={busy}>{plan ? at('save', LOCALE) : at('create', LOCALE)}</Button>
        </div>
      </form>
    </Dialog>
  );
}
