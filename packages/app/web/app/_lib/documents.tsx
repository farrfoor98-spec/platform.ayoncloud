'use client';
/**
 * Документы аккаунта в формах кабинета (change add-identity-documents): файл уходит сразу после выбора, форма отправляет только id.
 * Используют регистрация, «Добавить компанию» и «Профиль и компания».
 */
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Callout, DataRow, Dialog, DocumentField } from '@ayon/ui';
import { accountDocumentLabel, at } from '@ayon/dictionary';
import { documentField, requiredDocuments, type AccountDocumentSlot, type AccountKind } from '@ayon/types';
import { API_URL, LOCALE, ayon, formError } from './api';

type FieldName = (typeof documentField)[AccountDocumentSlot];
/** id и file — файл загружен в этой форме; savedId — документ, который уже есть у аккаунта. */
export interface FormDocument { id?: string; file?: File; name?: string; uploading?: boolean; error?: string; savedId?: string }
export type FormDocuments = Partial<Record<FieldName, FormDocument>>;

type SavedDocument = { id: string; slot: AccountDocumentSlot; fileName: string };
/** Документы аккаунта, загруженные раньше: показываются по имени, заново не отправляются. */
export function savedDocuments(list: SavedDocument[]): FormDocuments {
  return Object.fromEntries(list.map((d) => [documentField[d.slot], { name: d.fileName, savedId: d.id }]));
}
/** Тело запроса: только новые файлы. */
export function documentIds(v: FormDocuments): Partial<Record<FieldName, string>> {
  return Object.fromEntries(Object.entries(v).filter(([, d]) => d?.id).map(([k, d]) => [k, d!.id!]));
}
export const documentsUploading = (v: FormDocuments) => Object.values(v).some((d) => d?.uploading);
export const documentsChanged = (v: FormDocuments) => Object.values(v).some((d) => d?.id);

export function DocumentFields({ kind, value, onChange, errors, onPicked, registration, onExpired, ownerOf }: {
  kind: AccountKind; value: FormDocuments; onChange: Dispatch<SetStateAction<FormDocuments>>;
  /** Ошибки формы: ключи вида documents.passportFront. */
  errors: Record<string, string>; onPicked: (key: string) => void;
  /** До регистрации: подтверждённый номер вместо сессии. */
  registration?: { phone: string; token: string };
  /** Время на регистрацию истекло — номер нужно подтвердить ещё раз. */
  onExpired?: (message: string) => void;
  /** Аккаунт, которым владеет пользователь: его сохранённые документы можно открыть. */
  ownerOf?: string;
}) {
  const [opened, setOpened] = useState<Viewed | null>(null);
  async function pick(slot: AccountDocumentSlot, file: File) {
    const key = documentField[slot];
    const before = value[key];
    onPicked(`documents.${key}`);
    onChange((v) => ({ ...v, [key]: { ...before, name: file.name, uploading: true, error: undefined } }));
    const form = new FormData();
    form.append('slot', slot);
    if (registration) { form.append('phone', registration.phone); form.append('registrationToken', registration.token); }
    form.append('file', file, file.name);
    try {
      const d = await ayon(registration ? 'POST /v1/auth/register/documents' : 'POST /v1/accounts/documents', { body: form });
      onChange((v) => ({ ...v, [key]: { id: d.id, file, name: d.fileName } }));
    } catch (e) {
      const f = formError(e);
      // Прежний файл остаётся: неудачная замена его не отменяет.
      const expired = f.code === 'registration_expired' && onExpired;
      onChange((v) => ({ ...v, [key]: { ...before, uploading: false, error: expired ? undefined : f.message } }));
      if (expired) onExpired(f.message);
    }
  }
  return (
    <>
      {requiredDocuments[kind].map((slot) => {
        const key = documentField[slot];
        const d = value[key];
        const view: Viewed | undefined = d?.file ? { slot, name: d.name!, load: async () => d.file! }
          : d?.savedId && ownerOf ? { slot, name: d.name!, load: () => loadOwnFile(ownerOf, d.savedId!) } : undefined;
        const photo = slot !== 'company_certificate';
        return (
          <DocumentField key={slot} label={accountDocumentLabel[slot][LOCALE]} hint={at(photo ? 'documentPhotoHint' : 'documentFileHint', LOCALE)}
            accept={photo ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'}
            fileName={d?.name} uploading={d?.uploading} error={d?.error ?? errors[`documents.${key}`]} onPick={(f) => void pick(slot, f)} onOpen={view && (() => setOpened(view))} />
        );
      })}
      {opened && <DocumentViewer {...opened} onClose={() => setOpened(null)} />}
    </>
  );
}

/** Документы без замены, пока данные на проверке: имя файла и «Открыть» для владельца. */
export function DocumentRows({ documents, ownerOf }: { documents: SavedDocument[]; ownerOf?: string }) {
  const [opened, setOpened] = useState<Viewed | null>(null);
  return (
    <>
      {documents.map((d) => (
        <DataRow key={d.id} label={accountDocumentLabel[d.slot][LOCALE]}>
          <span className="flex flex-wrap items-center justify-end gap-2">
            <span className="break-all">{d.fileName}</span>
            {ownerOf && (
              <Button type="button" variant="ghost" size="sm" aria-label={`${at('open', LOCALE)}: ${accountDocumentLabel[d.slot][LOCALE]}`}
                onClick={() => setOpened({ slot: d.slot, name: d.fileName, load: () => loadOwnFile(ownerOf, d.id) })}>{at('open', LOCALE)}</Button>
            )}
          </span>
        </DataRow>
      ))}
      {opened && <DocumentViewer {...opened} onClose={() => setOpened(null)} />}
    </>
  );
}

interface Viewed { slot: AccountDocumentSlot; name: string; load: () => Promise<Blob> }

/** Файл по сессии владельца; каждый показ сервер пишет в аудит. */
async function loadOwnFile(accountId: string, documentId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/v1/accounts/${accountId}/documents/${documentId}/file`, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

/** Окно просмотра: фото из памяти браузера, PDF — «Скачать». */
function DocumentViewer({ slot, name, load, onClose }: Viewed & { onClose: () => void }) {
  const [file, setFile] = useState<{ url: string; pdf: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    let url = '';
    setFailed(false);
    load().then((b) => { if (live) { url = URL.createObjectURL(b); setFile({ url, pdf: b.type === 'application/pdf' }); } }, () => { if (live) setFailed(true); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
    // Окно создаётся заново на каждое открытие, load за время показа не меняется.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={accountDocumentLabel[slot][LOCALE]}>
      {failed ? (
        <Callout tone="bad">
          <div className="flex flex-col items-start gap-2">{at('documentLoadFailed', LOCALE)}<Button type="button" size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{at('documentRetry', LOCALE)}</Button></div>
        </Callout>
      ) : !file ? <p className="text-sm text-muted">{at('documentLoading', LOCALE)}</p>
        : file.pdf ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 break-all text-base text-ink">{name}</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => { const a = document.createElement('a'); a.href = file.url; a.download = name; a.click(); }}>{at('documentDownload', LOCALE)}</Button>
          </div>
        ) : <img src={file.url} alt={accountDocumentLabel[slot][LOCALE]} className="max-h-[70vh] w-full rounded-md bg-subtle object-contain" />}
    </Dialog>
  );
}
