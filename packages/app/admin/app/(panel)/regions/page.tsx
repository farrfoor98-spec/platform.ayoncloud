'use client';
/**
 * «Регионы и дата-центры» по артборду F-AdminRegions — только администратор (spec regions).
 * Статус и заметка о запуске сохраняются сразу; перевод из «Работает» — после подтверждения.
 */
import { useEffect, useState } from 'react';
import { Button, Callout, Dialog, EmptyState, Field, Input, PageBody, PageHeader, Panel, RegionMap, Section, SegmentedControl, Table, Td, Th, Tr } from '@ayon/ui';
import { at, authError, regionStatusLabel } from '@ayon/dictionary';
import type { RegionStatus } from '@ayon/types';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { useMe } from '../../_lib/me';

type Region = Awaited<ReturnType<typeof loadRegions>>[number];
const loadRegions = () => ayon('GET /v1/admin/regions', {});
const STATUSES: RegionStatus[] = ['live', 'build', 'plan', 'off'];

export default function RegionsPage() {
  const me = useMe();
  const [list, setList] = useState<Region[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { loadRegions().then(setList, () => setError(at('saveFailed', LOCALE))); }, []);

  if (me.role !== 'admin') return <PageBody><Callout tone="bad">{authError('forbidden', LOCALE)}</Callout></PageBody>;
  const replace = (r: Region) => setList((l) => l?.map((x) => (x.id === r.id ? r : x)) ?? null);
  return (
    <PageBody>
      <PageHeader title={at('regionsTitle', LOCALE)} subtitle={at('regionsLead', LOCALE)} />
      {error && <Callout tone="bad">{error}</Callout>}
      {list && list.length === 0 && <Section><Panel><EmptyState title={at('regionsEmpty', LOCALE)} /></Panel></Section>}
      {list && list.length > 0 && (
        <div className="flex flex-col gap-4">
          <Section><Table minWidth={880}>
            <thead><Tr><Th>{at('region', LOCALE)}</Th><Th>{at('regionStatus', LOCALE)}</Th><Th>{at('launchNote', LOCALE)}</Th></Tr></thead>
            <tbody>{list.map((r) => <RegionRow key={r.id} region={r} onSaved={replace} onError={setError} />)}</tbody>
          </Table></Section>
          <Section title={at('mapPreview', LOCALE)}>
            <Panel className="flex justify-center p-5">
              <RegionMap regions={list.map((r) => ({ ...r, note: r.launchNote }))} locale={LOCALE} width={420} />
            </Panel>
          </Section>
        </div>
      )}
    </PageBody>
  );
}

function RegionRow({ region, onSaved, onError }: { region: Region; onSaved: (r: Region) => void; onError: (m: string) => void }) {
  const [note, setNote] = useState(region.launchNote ?? '');
  const [noteError, setNoteError] = useState('');
  const [pending, setPending] = useState<RegionStatus | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(status: RegionStatus, launchNote: string | null | undefined) {
    setBusy(true); onError(''); setNoteError('');
    try {
      const r = await ayon('PATCH /v1/admin/regions/:id', { params: { id: region.id }, body: { status, launchNote } });
      onSaved(r);
      setNote(r.launchNote ?? '');
      setPending(null);
    } catch (e) {
      const f = formError(e);
      if (f.fields.launchNote) setNoteError(f.fields.launchNote);
      else onError(f.status === 403 ? f.message : at('saveFailed', LOCALE));
    } finally { setBusy(false); }
  }

  /** Из «Работает» в любой другой статус — новые заказы закроются: сначала подтверждение. */
  function changeStatus(v: string) {
    const status = v as RegionStatus;
    if (status === region.status) return;
    if (region.status === 'live') setPending(status);
    else void save(status, undefined);
  }

  const dirty = note.trim() !== (region.launchNote ?? '');
  return (
    <Tr>
      <Td className="font-semibold text-ink">{region.name}</Td>
      <Td>
        <SegmentedControl label={at('regionStatus', LOCALE)} value={region.status} onValueChange={changeStatus}
          items={STATUSES.map((s) => ({ value: s, label: regionStatusLabel[s][LOCALE] }))} />
        <Dialog open={pending !== null} onOpenChange={(o) => { if (!o) setPending(null); }}
          title={at('regionCloseTitle', LOCALE, { name: region.name })}
          description={at('regionCloseText', LOCALE, { name: region.name })}
          footer={<>
            <Button variant="secondary" onClick={() => setPending(null)}>{at('cancel', LOCALE)}</Button>
            <Button variant="danger" loading={busy} onClick={() => pending && save(pending, undefined)}>{at('regionCloseConfirm', LOCALE)}</Button>
          </>} />
      </Td>
      <Td>
        <form className="flex items-start gap-2" noValidate onSubmit={(e) => { e.preventDefault(); void save(region.status, note); }}>
          <Field label={at('launchNote', LOCALE)} hint={dirty && !noteError ? at('launchNoteHint', LOCALE) : undefined} error={noteError} className="min-w-56 flex-1 [&>label]:sr-only">
            <Input value={note} placeholder={at('launchNotePlaceholder', LOCALE)} onChange={(e) => { setNote(e.target.value); setNoteError(''); }} />
          </Field>
          {dirty && <Button type="submit" size="sm" loading={busy}>{at('save', LOCALE)}</Button>}
        </form>
      </Td>
    </Tr>
  );
}
