'use client';
/** Второй фактор в админке (change add-2fa): резервные коды после первого подключения и сброс защиты с причиной. */
import { useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Textarea } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from './api';

/** 10 резервных кодов: списком в 2 колонки, «Скачать коды» (ayon-backup-codes.txt), «Я сохранил коды». */
export function BackupCodesList({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  function download() {
    const url = URL.createObjectURL(new Blob([`AYON cloud — ${at('backupCodesTitle', LOCALE)}\n\n${codes.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'ayon-backup-codes.txt' });
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-base text-body">{at('backupCodesLead', LOCALE)}</p>
      <ol className="grid grid-cols-2 gap-2">{codes.map((c) => <li key={c} className="rounded-md bg-subtle px-3 py-2 text-center font-mono text-base text-ink">{c}</li>)}</ol>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={download}>{at('downloadCodes', LOCALE)}</Button>
        <Button type="button" onClick={onSaved}>{at('codesSaved', LOCALE)}</Button>
      </div>
    </div>
  );
}

/** «Сбросить двухфакторную защиту»: только после проверки личности, причина 3–300 символов уходит в журнал. */
export function ResetTotp({ userId, onDone }: { userId: string; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await ayon('POST /v1/admin/users/:id/reset-totp', { params: { id: userId }, body: { reason } });
      setOpen(false); setReason('');
      await onDone();
    } catch (err) { const f = formError(err); setError(f.fields.reason ?? f.message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setError(''); }} title={at('resetTotpTitle', LOCALE)} description={at('resetTotpLead', LOCALE)}
      trigger={<Button size="sm" variant="ghost">{at('resetTotp', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={at('resetTotpReason', LOCALE)} error={error || undefined}>
          <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>
          <Button type="submit" variant="danger" loading={busy}>{at('resetTotpConfirm', LOCALE)}</Button>
        </div>
      </form>
    </Dialog>
  );
}
