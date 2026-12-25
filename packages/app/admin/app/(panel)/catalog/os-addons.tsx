'use client';
/** Вкладки «ОС» и «Дополнения» на странице «Тарифы и цены» (change add-catalog-admin). Изменения — только администратор. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Callout, Dialog, EmptyState, Field, Input, Money, Panel, Section, Select, Switch, Table, Td, Th, Tr } from '@ayon/ui';
import { at, osGroupLabel } from '@ayon/dictionary';
import type { OsGroup } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';

type Os = Awaited<ReturnType<typeof loadOs>>[number];
const loadOs = () => ayon('GET /v1/admin/catalog/os', {});
type Addon = Awaited<ReturnType<typeof loadAddons>>[number];
const loadAddons = () => ayon('GET /v1/admin/catalog/addons', {});
const GROUPS: OsGroup[] = ['os', 'panel', 'app'];

/** Выключенный образ пропадает из мастера; работающие серверы на нём не затрагиваются. */
export function OsTab({ isAdmin }: { isAdmin: boolean }) {
  const [list, setList] = useState<Os[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => loadOs().then(setList, () => setError(at('catalogLoadFailed', LOCALE))), []);
  useEffect(() => { void reload(); }, [reload]);

  async function toggle(o: Os, isActive: boolean) {
    setError('');
    try {
      const r = await ayon('PATCH /v1/admin/catalog/os/:id', { params: { id: o.id }, body: { name: o.name, group: o.group, isActive } });
      setList((l) => l?.map((x) => (x.id === r.id ? r : x)) ?? null);
    } catch { setError(at('saveFailed', LOCALE)); }
  }

  return (
    <div className="flex flex-col gap-4">
      {isAdmin && <div className="flex justify-end"><NewOs onDone={reload} /></div>}
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <Section><Panel><EmptyState title={at('osEmpty', LOCALE)} /></Panel></Section>}
      {list && list.length > 0 && (
        <Section><Table minWidth={640}>
          <thead><Tr><Th>{at('title', LOCALE)}</Th><Th>{at('osId', LOCALE)}</Th><Th>{at('osGroup', LOCALE)}</Th><Th>{at('osActive', LOCALE)}</Th></Tr></thead>
          <tbody>
            {list.map((o) => (
              <Tr key={o.id}>
                <Td className="font-semibold text-ink">{o.name}</Td>
                <Td>{o.id}</Td>
                <Td>{osGroupLabel[o.group][LOCALE]}</Td>
                <Td><Switch label={<span className="sr-only">{at('osActive', LOCALE)}</span>} checked={o.isActive} disabled={!isAdmin} onCheckedChange={(v) => toggle(o, v)} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
    </div>
  );
}

function NewOs({ onDone }: { onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ id: '', name: '', group: 'os' as OsGroup });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFields({});
    try {
      await ayon('POST /v1/admin/catalog/os', { body: { ...v, isActive: true } });
      setOpen(false); setV({ id: '', name: '', group: 'os' });
      await onDone();
    } catch (err) { const f = formError(err); setFields(Object.keys(f.fields).length ? f.fields : { _: at('saveFailed', LOCALE) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={at('newOs', LOCALE)} trigger={<Button>{at('newOs', LOCALE)}</Button>}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {fields._ && <Callout tone="bad">{fields._}</Callout>}
        <Field label={at('title', LOCALE)} error={fields.name}><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label={at('osId', LOCALE)} hint="ubuntu-24.04" error={fields.id}><Input value={v.id} onChange={(e) => setV({ ...v, id: e.target.value })} /></Field>
        <Field label={at('osGroup', LOCALE)}>
          <Select value={v.group} onChange={(e) => setV({ ...v, group: e.target.value as OsGroup })}>
            {GROUPS.map((g) => <option key={g} value={g}>{osGroupLabel[g][LOCALE]}</option>)}
          </Select>
        </Field>
        <Button type="submit" loading={busy}>{at('create', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}

export function AddonsTab({ isAdmin }: { isAdmin: boolean }) {
  const [list, setList] = useState<Addon[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => loadAddons().then(setList, () => setError(at('catalogLoadFailed', LOCALE))), []);
  useEffect(() => { void reload(); }, [reload]);
  return (
    <div className="flex flex-col gap-4">
      {isAdmin && <div className="flex justify-end"><AddonDialog onDone={reload} /></div>}
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <Section><Panel><EmptyState title={at('addonsEmpty', LOCALE)} /></Panel></Section>}
      {list && list.length > 0 && (
        <Section><Table minWidth={640}>
          <thead><Tr><Th>{at('title', LOCALE)}</Th><Th>{at('code', LOCALE)}</Th><Th>{at('planPrice', LOCALE)}</Th>{isAdmin && <Th>{at('actions', LOCALE)}</Th>}</Tr></thead>
          <tbody>
            {list.map((a) => (
              <Tr key={a.id}>
                <Td className="font-semibold text-ink">{a.name}</Td>
                <Td>{a.code}</Td>
                <Td><Money dirams={a.priceMonthly} locale={LOCALE} />{at('perMonth', LOCALE)}</Td>
                {isAdmin && <Td><AddonDialog addon={a} onDone={reload} /></Td>}
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
    </div>
  );
}

function AddonDialog({ addon, onDone }: { addon?: Addon; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const blank = { code: addon?.code ?? '', name: addon?.name ?? '', price: addon ? String(addon.priceMonthly / 100) : '' };
  const [v, setV] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFields({});
    const price = v.price.trim() === '' ? NaN : Math.round(Number(v.price.replace(',', '.')) * 100);
    const body = { code: v.code.trim(), name: v.name, priceMonthly: price };
    try {
      if (addon) await ayon('PATCH /v1/admin/catalog/addons/:id', { params: { id: addon.id }, body });
      else await ayon('POST /v1/admin/catalog/addons', { body });
      setOpen(false); if (!addon) setV(blank);
      await onDone();
    } catch (err) { const f = formError(err); setFields(Object.keys(f.fields).length ? f.fields : { _: at('saveFailed', LOCALE) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen} title={addon ? addon.name : at('newAddon', LOCALE)}
      trigger={addon ? <Button size="sm" variant="ghost">{at('edit', LOCALE)}</Button> : <Button>{at('newAddon', LOCALE)}</Button>}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {fields._ && <Callout tone="bad">{fields._}</Callout>}
        <Field label={at('title', LOCALE)} error={fields.name}><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label={at('code', LOCALE)} hint={at('codeHint', LOCALE)} error={fields.code}><Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} /></Field>
        <Field label={at('priceMonthly', LOCALE)} error={fields.priceMonthly}><Input inputMode="decimal" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} /></Field>
        <Button type="submit" loading={busy}>{at('save', LOCALE)}</Button>
      </form>
    </Dialog>
  );
}
