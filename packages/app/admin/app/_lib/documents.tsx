'use client';
/**
 * Документы аккаунта для модератора и администратора (change add-identity-documents, spec identity-documents → Document access by role).
 * Содержимое берётся по сессии и показывается из памяти браузера; каждый показ сервер пишет в аудит.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Callout } from '@ayon/ui';
import { accountDocumentLabel, at } from '@ayon/dictionary';
import { requiredDocuments, type AccountKind } from '@ayon/types';
import { API_URL, LOCALE, ayon } from './api';

export const loadDocuments = (id: string) => ayon('GET /v1/admin/accounts/:id/documents', { params: { id } });
export type AccountDocument = Awaited<ReturnType<typeof loadDocuments>>[number];

/** Все обязательные документы на месте; то же проверяет сервер при одобрении. */
export const documentsComplete = (kind: AccountKind, documents: AccountDocument[]) => requiredDocuments[kind].every((slot) => documents.some((d) => d.slot === slot));

async function loadFile(accountId: string, documentId: string): Promise<string> {
  const res = await fetch(`${API_URL}/v1/admin/accounts/${accountId}/documents/${documentId}/file`, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

export function AccountDocuments({ accountId, documents }: { accountId: string; documents: AccountDocument[] }) {
  if (documents.length === 0) return <Callout tone="warn">{at('documentsMissing', LOCALE)}</Callout>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {documents.map((d) => (
        <figure key={d.id} className="flex min-w-0 flex-col gap-2">
          <figcaption className="text-sm font-medium text-body">{accountDocumentLabel[d.slot][LOCALE]}</figcaption>
          {d.kind === 'pdf' ? <PdfDocument accountId={accountId} d={d} /> : <PhotoDocument accountId={accountId} d={d} />}
        </figure>
      ))}
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Callout tone="bad">
      <div className="flex flex-col items-start gap-2">{at('documentLoadFailed', LOCALE)}<Button size="sm" variant="secondary" onClick={onRetry}>{at('documentRetry', LOCALE)}</Button></div>
    </Callout>
  );
}

function PhotoDocument({ accountId, d }: { accountId: string; d: AccountDocument }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    let made = '';
    setFailed(false);
    loadFile(accountId, d.id).then((u) => { if (live) { made = u; setUrl(u); } else URL.revokeObjectURL(u); }, () => { if (live) setFailed(true); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [accountId, d.id, attempt]);
  if (failed) return <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />;
  if (!url) return <p className="text-sm text-muted">{at('documentLoading', LOCALE)}</p>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex flex-col gap-2 text-sm font-medium text-brand underline underline-offset-4">
      <img src={url} alt={accountDocumentLabel[d.slot][LOCALE]} className="max-h-64 w-full rounded-md border border-line bg-subtle object-contain" />
      {at('documentOpen', LOCALE)}
    </a>
  );
}

function PdfDocument({ accountId, d }: { accountId: string; d: AccountDocument }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const download = useCallback(async () => {
    setBusy(true); setFailed(false);
    try {
      const url = await loadFile(accountId, d.id);
      const a = document.createElement('a');
      a.href = url; a.download = d.fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { setFailed(true); } finally { setBusy(false); }
  }, [accountId, d.id, d.fileName]);
  if (failed) return <LoadFailed onRetry={() => void download()} />;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="min-w-0 break-all text-base text-ink">{d.fileName}</span>
      <Button size="sm" variant="secondary" loading={busy} onClick={() => void download()}>{at('documentDownload', LOCALE)}</Button>
    </div>
  );
}
