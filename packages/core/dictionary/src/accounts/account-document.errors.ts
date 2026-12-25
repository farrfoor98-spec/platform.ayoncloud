import type { AccountDocumentErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Документы аккаунта (change add-identity-documents). Тексты — из specs/identity-documents.

export const accountDocumentErrorText: Dict<AccountDocumentErrorCode> = {
  document_required: { ru: 'Загрузите документ', tg: 'Ҳуҷҷатро бор кунед', en: 'Upload the document' },
  document_photo_type: { ru: 'Загрузите фото в формате JPG или PNG', tg: 'Аксро дар формати JPG ё PNG бор кунед', en: 'Upload a JPG or PNG photo' },
  document_type: { ru: 'Загрузите файл в формате JPG, PNG или PDF', tg: 'Файлро дар формати JPG, PNG ё PDF бор кунед', en: 'Upload a JPG, PNG or PDF file' },
  document_too_large: { ru: 'Файл больше 10 МБ', tg: 'Файл аз 10 МБ калон аст', en: 'The file is larger than 10 MB' },
  document_invalid: { ru: 'Файл не найден — загрузите его заново', tg: 'Файл ёфт нашуд — онро аз нав бор кунед', en: 'File not found — upload it again' },
  document_rate_limited: { ru: 'Слишком много загрузок. Попробуйте через час', tg: 'Боркуниҳо аз ҳад зиёданд. Баъд аз як соат кӯшиш кунед', en: 'Too many uploads. Try again in an hour' },
  document_not_found: { ru: 'Документ не найден', tg: 'Ҳуҷҷат ёфт нашуд', en: 'Document not found' },
  review_documents_missing: { ru: 'Документы не загружены. Верните аккаунт на исправление', tg: 'Ҳуҷҷатҳо бор карда нашудаанд. Ҳисобро барои ислоҳ баргардонед', en: 'Documents are missing. Return the account for correction' },
};
