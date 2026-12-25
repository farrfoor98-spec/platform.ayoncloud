import type { AccountDocumentSlot } from '@ayon/types';
import type { Dict } from '../shared';

/** Названия документов в формах и карточке проверки (change add-identity-documents). */
export const accountDocumentLabel: Dict<AccountDocumentSlot> = {
  passport_front: { ru: 'Паспорт: лицевая сторона', tg: 'Шиноснома: тарафи пеш', en: 'Passport: front side' },
  passport_back: { ru: 'Паспорт: обратная сторона', tg: 'Шиноснома: тарафи пушт', en: 'Passport: back side' },
  company_certificate: { ru: 'Шаҳодатнома (свидетельство о регистрации)', tg: 'Шаҳодатнома дар бораи бақайдгирӣ', en: 'Shahodatnoma (registration certificate)' },
};
