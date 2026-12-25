import type { Locale } from '@ayon/types';

/** Загрузка и показ документов аккаунта (change add-identity-documents). Подключается в authText. */
export const accountDocumentTexts = {
  documentsTitle: { ru: 'Документы', tg: 'Ҳуҷҷатҳо', en: 'Documents' },
  documentChoose: { ru: 'Выбрать файл', tg: 'Интихоби файл', en: 'Choose file' },
  documentReplace: { ru: 'Заменить', tg: 'Иваз кардан', en: 'Replace' },
  documentUploading: { ru: 'Загружаем…', tg: 'Бор мешавад…', en: 'Uploading…' },
  documentLoading: { ru: 'Открываем…', tg: 'Кушода мешавад…', en: 'Opening…' },
  documentPhotoHint: { ru: 'JPG или PNG, до 10 МБ', tg: 'JPG ё PNG, то 10 МБ', en: 'JPG or PNG, up to 10 MB' },
  documentFileHint: { ru: 'JPG, PNG или PDF, до 10 МБ', tg: 'JPG, PNG ё PDF, то 10 МБ', en: 'JPG, PNG or PDF, up to 10 MB' },
  documentsMissing: { ru: 'Документы не загружены', tg: 'Ҳуҷҷатҳо бор карда нашудаанд', en: 'Documents not uploaded' },
  documentLoadFailed: { ru: 'Не удалось загрузить документ', tg: 'Ҳуҷҷатро бор кардан нашуд', en: 'Could not load the document' },
  documentRetry: { ru: 'Повторить', tg: 'Такрор кардан', en: 'Retry' },
  documentShow: { ru: 'Показать документы', tg: 'Нишон додани ҳуҷҷатҳо', en: 'Show documents' },
  documentOpen: { ru: 'Открыть в полном размере', tg: 'Дар андозаи пурра кушодан', en: 'Open full size' },
  documentDownload: { ru: 'Скачать', tg: 'Боргирӣ', en: 'Download' },
} satisfies Record<string, Record<Locale, string>>;
