'use client';
/**
 * Переписка по обращению и выбор вложений (change add-support-tickets): общие для кабинета и админки.
 * Компоненты не ходят в API — загрузку и открытие файла передаёт страница.
 */
import { useRef, useState, type ReactNode } from 'react';
import { at } from '@ayon/dictionary';
import { ATTACHMENTS_PER_MESSAGE } from '@ayon/types';
import { useLocale } from '../lib/i18n.js';
import { cn } from '../lib/cn.js';
import { Button } from './button.js';

export interface TicketFile { id: string; fileName: string; sizeBytes: number }
export interface TicketFeedMessage {
  id: string; body: string; createdAt: string; attachments: TicketFile[];
  /** Готовая подпись автора: «Вы» или «Фаррух, инженер». */
  author: ReactNode;
  /** Клиент — справа на синем, сотрудник — слева на сером; заметка — на warn-soft с подписью «Заметка». */
  side: 'client' | 'staff';
  internal?: boolean;
}

/** «2,4 МБ», «830 КБ». */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

/** «13:52» сегодня, иначе «12.12.2026, 13:52» — время Душанбе. */
export function ticketTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const tz = { timeZone: 'Asia/Dushanbe' } as const;
  const day = (x: Date) => new Intl.DateTimeFormat('ru-RU', { ...tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(x);
  const time = new Intl.DateTimeFormat('ru-RU', { ...tz, hour: '2-digit', minute: '2-digit' }).format(d);
  return day(d) === day(now) ? time : `${day(d)}, ${time}`;
}

/** Лента сообщений: текст как обычный текст (переносы сохраняются), вложения — кнопки, ссылку открывает страница. */
export function TicketFeed({ messages, onOpenFile }: { messages: TicketFeedMessage[]; onOpenFile: (id: string) => void }) {
  const locale = useLocale();
  return (
    <ol className="flex flex-col gap-3">
      {messages.map((m) => (
        <li key={m.id} className={cn('flex', m.side === 'client' ? 'justify-end' : 'justify-start')}>
          <article className={cn('flex max-w-[min(100%,640px)] flex-col gap-1.5', m.side === 'client' ? 'items-end' : 'items-start')}>
            <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span className="font-semibold text-body">{m.author}</span>
              <time dateTime={m.createdAt}>{ticketTime(m.createdAt)}</time>
              {m.internal && <span className="rounded-full bg-warn-soft px-2 text-xs font-semibold text-warn-ink">{at('noteBadge', locale)}</span>}
            </header>
            <p className={cn(
              'max-w-full whitespace-pre-wrap break-words rounded-lg border px-3.5 py-2.5 text-base',
              m.internal ? 'border-warn-dot bg-warn-soft text-ink' : m.side === 'client' ? 'border-brand-fill bg-brand-fill text-white' : 'border-line bg-subtle text-ink',
            )}>{m.body}</p>
            {m.attachments.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {m.attachments.map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => onOpenFile(f.id)}
                      className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm text-brand hover:bg-subtle">
                      <span className="truncate">{f.fileName}</span><span className="shrink-0 text-muted">{fileSize(f.sizeBytes)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </li>
      ))}
    </ol>
  );
}

export interface PickedFile { key: string; name: string; size: number; id?: string; error?: string }

/**
 * «Приложить файл»: файл уходит на сервер сразу; ошибки файлов («Файл больше 10 МБ», формат, «Не больше 5 файлов») —
 * у списка вложений. onUpload возвращает id или бросает ошибку с готовым текстом.
 */
export function AttachmentPicker({ files, onChange, onUpload, disabled }: {
  files: PickedFile[]; onChange: (f: PickedFile[]) => void; onUpload: (file: File) => Promise<string>; disabled?: boolean;
}) {
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [limitError, setLimitError] = useState('');
  const latest = useRef(files);
  latest.current = files;
  const set = (f: PickedFile[]) => { latest.current = f; onChange(f); };

  async function pick(list: FileList | null) {
    if (!list) return;
    setLimitError('');
    const room = ATTACHMENTS_PER_MESSAGE - latest.current.filter((f) => !f.error).length;
    const chosen = [...list];
    if (chosen.length > room) setLimitError(at('attachLimitText', locale));
    const added = chosen.slice(0, Math.max(room, 0)).map((file) => ({ file, item: { key: `${Date.now()}-${Math.random()}`, name: file.name, size: file.size } as PickedFile }));
    set([...latest.current, ...added.map((a) => a.item)]);
    await Promise.all(added.map(async ({ file, item }) => {
      try {
        const id = await onUpload(file);
        set(latest.current.map((f) => (f.key === item.key ? { ...f, id } : f)));
      } catch (e) {
        set(latest.current.map((f) => (f.key === item.key ? { ...f, error: e instanceof Error ? e.message : String(e) } : f)));
      }
    }));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={() => input.current?.click()}>{at('attachFile', locale)}</Button>
        <span className="text-sm text-muted">{at('attachHint', locale)}</span>
        <input ref={input} type="file" multiple hidden accept=".png,.jpg,.jpeg,.pdf,.txt,.log"
          onChange={(e) => { void pick(e.target.files); e.target.value = ''; }} />
      </div>
      {limitError && <p role="alert" className="text-sm text-bad-ink">{limitError}</p>}
      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {files.map((f) => (
            <li key={f.key} className="flex flex-col gap-0.5">
              <span className="flex min-h-10 items-center gap-3 rounded-md border border-line bg-surface px-3 text-sm">
                <span className="min-w-0 flex-1 truncate text-body">{f.name}</span>
                <span className="shrink-0 text-muted">{f.id || f.error ? fileSize(f.size) : at('attachUploading', locale)}</span>
                <button type="button" onClick={() => set(latest.current.filter((x) => x.key !== f.key))}
                  className="shrink-0 rounded px-1 font-medium text-brand hover:underline">{at('attachRemove', locale)}</button>
              </span>
              {f.error && <span role="alert" className="text-sm text-bad-ink">{f.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** id готовых файлов; пока что-то грузится — null (кнопку «Отправить» держать неактивной). */
export function readyAttachmentIds(files: PickedFile[]): string[] | null {
  if (files.some((f) => !f.id && !f.error)) return null;
  return files.filter((f) => f.id).map((f) => f.id!);
}
