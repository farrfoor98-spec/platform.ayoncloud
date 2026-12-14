import { z } from 'zod';

// ---- Клиенты в панели сотрудников (change add-admin-clients, spec admin-clients)

/** Не больше стольких аккаунтов в результате поиска. */
export const CLIENT_SEARCH_LIMIT = 50;
/** Последние записи журнала аудита в карточке клиента. */
export const CLIENT_AUDIT_LIMIT = 50;
/** Причина ограничения аккаунта — от 3 до 300 символов после обрезки пробелов. */
export const RESTRICT_REASON_MIN = 3;
export const RESTRICT_REASON_MAX = 300;

/** Что сотрудник открывает кнопкой «Показать»: телефон участника или банковские реквизиты компании. */
export const ClientRevealField = z.enum(['phone', 'bank']);
export type ClientRevealField = z.infer<typeof ClientRevealField>;

/** Действия журнала аудита, которые пишет это изменение. */
export const CLIENT_AUDIT_ACTIONS = {
  phoneRevealed: 'client.phone.revealed',
  bankRevealed: 'client.bank.revealed',
  restricted: 'account.restricted',
  unrestricted: 'account.unrestricted',
} as const;
