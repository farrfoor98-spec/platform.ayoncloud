'use client';
/**
 * Второй фактор в кабинете: подключение приложения (QR, ключ, код) → резервные коды (change add-2fa),
 * перевыпуск резервных кодов и привязка Telegram в «Безопасности».
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Badge, Button, Callout, CodeLine, DataRow, Dialog, Field, Input } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from './api';
import { QrCode } from './qr';

export function TwoFactorSetup({ onDone, secondary }: { onDone: () => void; secondary?: ReactNode }) {
  const [setup, setSetup] = useState<{ otpauthUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ayon('POST /v1/auth/totp/setup', {}).then(setSetup, (e) => setError(formError(e).message));
  }, []);

  async function confirm(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      setCodes((await ayon('POST /v1/auth/totp/confirm', { body: { code } })).backupCodes);
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }

  // Защита уже включена: коды показываются один раз, закрыть шаг можно только кнопкой «Я сохранил коды».
  if (codes) return <BackupCodesList codes={codes} onSaved={onDone} />;

  return (
    <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
      <p className="text-base text-body">{at('twoFactorScan', LOCALE)}</p>
      {error && <Callout tone="bad">{error}</Callout>}
      {setup && (
        <div className="flex flex-col items-start gap-3">
          <QrCode value={setup.otpauthUrl} label={at('twoFactorTitle', LOCALE)} />
          <CodeLine code={setup.secret} />
        </div>
      )}
      <Field label={at('totpCode', LOCALE)}>
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy} disabled={!setup || code.length !== 6}>{at('enable', LOCALE)}</Button>
        {secondary}
      </div>
    </form>
  );
}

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

/** «Осталось резервных кодов: N» и «Новые резервные коды» — с кодом из приложения; прежние перестают работать. */
export function BackupCodesRow({ left, onDone }: { left: number; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      setCodes((await ayon('POST /v1/auth/backup-codes', { body: { code } })).backupCodes);
      setCode('');
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }
  function close(o: boolean) {
    setOpen(o);
    if (!o) { setCodes(null); setError(''); void onDone(); }
  }
  return (
    <DataRow label={at('backupCodesTitle', LOCALE)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={left ? 'text-body' : 'text-bad-ink'}>{left ? at('backupCodesLeft', LOCALE, { n: String(left) }) : at('backupCodesNone', LOCALE)}</span>
        <Dialog open={open} onOpenChange={close} title={at(codes ? 'backupCodesTitle' : 'newBackupCodes', LOCALE)} description={codes ? undefined : at('newBackupCodesLead', LOCALE)}
          trigger={<Button variant="secondary" size="sm">{at('newBackupCodes', LOCALE)}</Button>}>
          {codes ? <BackupCodesList codes={codes} onSaved={() => close(false)} /> : (
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
              {error && <Callout tone="bad">{error}</Callout>}
              <Field label={at('totpCode', LOCALE)}>
                <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              </Field>
              <Button type="submit" loading={busy} disabled={code.length !== 6}>{at('newBackupCodes', LOCALE)}</Button>
            </form>
          )}
        </Dialog>
      </div>
    </DataRow>
  );
}

/** «Telegram: Привязан / Не привязан». Привязка — ссылка на бота; статус обновляется при возврате на вкладку. */
export function TelegramRow({ linked, onChange }: { linked: boolean; onChange: () => Promise<void> }) {
  const [started, setStarted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!started || linked) return;
    const refresh = () => { if (document.visibilityState === 'visible') void onChange(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [started, linked, onChange]);

  async function link() {
    setBusy(true); setError('');
    // Окно открывается до запроса: иначе браузер посчитает его всплывающим.
    const tab = window.open('', '_blank');
    try {
      const { url } = await ayon('POST /v1/auth/telegram/link', {});
      if (tab) tab.location.href = url; else window.location.href = url;
      setStarted(true);
    } catch (err) { tab?.close(); setError(formError(err).message); } finally { setBusy(false); }
  }
  async function unlink() {
    setBusy(true); setError('');
    try { await ayon('DELETE /v1/auth/telegram/link', {}); setStarted(false); await onChange(); }
    catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }

  return (
    <DataRow label={at('telegramTitle', LOCALE)}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-3">
            <Badge tone={linked ? 'ok' : 'mute'}>{at(linked ? 'telegramLinked' : 'telegramNotLinked', LOCALE)}</Badge>
            <span className="text-sm text-muted">{at('telegramHint', LOCALE)}</span>
          </span>
          {linked
            ? <Button variant="secondary" size="sm" loading={busy} onClick={unlink}>{at('unlinkTelegram', LOCALE)}</Button>
            : <Button variant="secondary" size="sm" loading={busy} onClick={link}>{at('linkTelegram', LOCALE)}</Button>}
        </div>
        {error && <Callout tone="bad">{error}</Callout>}
        {started && !linked && <Callout tone="info">{at('telegramLinkStarted', LOCALE)}</Callout>}
      </div>
    </DataRow>
  );
}
