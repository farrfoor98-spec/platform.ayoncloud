import type { ClientErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Клиенты и ограничение аккаунта (change add-admin-clients). Тексты — из specs/admin-clients.

export const clientErrorText: Dict<ClientErrorCode> = {
  account_blocked: { ru: 'Аккаунт ограничен. Свяжитесь с поддержкой', tg: 'Аккаунт маҳдуд шудааст. Бо дастгирӣ тамос гиред', en: 'The account is restricted. Contact support' },
  restrict_reason_length: { ru: 'Укажите причину', tg: 'Сабабро нишон диҳед', en: 'Enter a reason' },
  client_not_found: { ru: 'Клиент не найден', tg: 'Мизоҷ ёфт нашуд', en: 'Client not found' },
};
