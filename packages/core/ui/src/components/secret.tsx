'use client';
import { useState } from 'react';
import { useLocale } from '../lib/i18n.js';
import { t } from '../lib/strings.js';
import { Button } from './button.js';

async function copyText(v: string) {
  try { await navigator.clipboard.writeText(v); return true; } catch { return false; }
}

/**
 * Секрет (пароль сервера): скрыт до «Показать». onReveal может запросить значение у API
 * (POST …/credentials/reveal) — так каждый показ попадает в аудит.
 */
export function SecretField({ label, onReveal, warning }: { label: string; onReveal: () => Promise<string>; warning?: string }) {
  const locale = useLocale();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 rounded-md bg-subtle p-3.5">
        <div className="flex min-w-52 flex-1 flex-col gap-1">
          <span className="text-sm text-muted">{label}</span>
          <span className="font-mono text-md tracking-wide text-ink">{value ?? '••••••••••••'}</span>
        </div>
        {value === null ? (
          <Button size="sm" loading={busy} onClick={async () => { setBusy(true); try { setValue(await onReveal()); } finally { setBusy(false); } }}>{t('show', locale)}</Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={async () => setCopied(await copyText(value))}>{t('copy', locale)}</Button>
        )}
      </div>
      <p aria-live="polite" className="min-h-5 text-sm">
        {copied ? <span className="text-ok-ink">{t('copied', locale)}</span> : value !== null && warning ? <span className="text-warn-ink">{warning}</span> : null}
      </p>
    </div>
  );
}

/** Строка команды с кнопкой копирования: ssh root@203.0.113.24. inline — светлая, для ячейки таблицы (IP-адрес). */
export function CodeLine({ code, inline }: { code: string; inline?: boolean }) {
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  if (inline) {
    return (
      <span className="flex items-center gap-1 whitespace-nowrap">
        <code className="font-mono text-sm text-body">{code}</code>
        <button type="button" onClick={async () => setCopied(await copyText(code))} className="-my-2 h-10 rounded-md px-2 text-sm font-medium text-brand hover:bg-brand-soft">
          <span aria-live="polite">{copied ? t('copied', locale) : t('copy', locale)}</span>
        </button>
      </span>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-md bg-navy py-1.5 pl-3.5 pr-1.5 text-white">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-base">{code}</code>
      <button type="button" onClick={async () => setCopied(await copyText(code))} className="h-10 shrink-0 rounded-md border border-white/25 px-3 text-sm hover:bg-white/10">
        <span aria-live="polite">{copied ? t('copied', locale) : t('copy', locale)}</span>
      </button>
    </div>
  );
}
