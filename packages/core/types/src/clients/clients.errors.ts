import { z } from 'zod';

/** Коды ошибок раздела «Клиенты» и ограничения аккаунта (change add-admin-clients). Текст — в @ayon/dictionary (clientErrorText). */
export const ClientErrorCode = z.enum([
  'account_blocked',
  'restrict_reason_length',
  'client_not_found',
]);
export type ClientErrorCode = z.infer<typeof ClientErrorCode>;
