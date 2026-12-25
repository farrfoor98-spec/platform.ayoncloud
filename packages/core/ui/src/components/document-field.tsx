'use client';
/** Поле документа (change add-identity-documents): один файл — «Выбрать файл», «Загружаем…», имя и «Заменить», ошибка под полем. */
import { useId, useRef, type ReactNode } from 'react';
import { at } from '@ayon/dictionary';
import { cn } from '../lib/cn.js';
import { useLocale } from '../lib/i18n.js';
import { Button } from './button.js';

export interface DocumentFieldProps {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Имя загруженного (или загружаемого) файла. */
  fileName?: string;
  uploading?: boolean;
  /** Типы для выбора файла: 'image/jpeg,image/png'. Формат всё равно проверяет сервер. */
  accept: string;
  onPick: (file: File) => void;
  /** Показать загруженный файл; без него кнопки «Открыть» нет. */
  onOpen?: () => void;
  className?: string;
}

export function DocumentField({ label, hint, error, fileName, uploading, accept, onPick, onOpen, className }: DocumentFieldProps) {
  const locale = useLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)} role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="text-base font-medium text-body">{label}</span>
      <div className={cn('flex min-h-11 items-center gap-3 rounded-md border bg-surface py-1.5 pl-3 pr-1.5', error ? 'border-bad-ink' : 'border-field')}>
        <span className={cn('min-w-0 flex-1 truncate text-base', fileName && !uploading ? 'text-ink' : 'text-muted')} aria-live="polite">
          {uploading ? at('documentUploading', locale) : fileName ?? '—'}
        </span>
        {onOpen && fileName && !uploading && (
          <Button type="button" variant="ghost" size="sm" onClick={onOpen} aria-label={`${at('open', locale)}: ${label}`}>{at('open', locale)}</Button>
        )}
        <Button type="button" variant="secondary" size="sm" disabled={uploading} onClick={() => input.current?.click()}
          aria-label={`${at(fileName ? 'documentReplace' : 'documentChoose', locale)}: ${label}`} aria-describedby={noteId}>
          {at(fileName ? 'documentReplace' : 'documentChoose', locale)}
        </Button>
        <input ref={input} type="file" hidden accept={accept} data-document-input
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }} />
      </div>
      {error ? <p id={noteId} role="alert" className="text-sm font-medium text-bad-ink">{error}</p> : hint && <p id={noteId} className="text-sm text-muted">{hint}</p>}
    </div>
  );
}
