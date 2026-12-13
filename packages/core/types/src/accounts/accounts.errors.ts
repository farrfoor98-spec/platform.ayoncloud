import { z } from 'zod';

/** Коды ошибок профиля, аккаунтов и SSH-ключей (change add-account-profile). Текст для человека — в @ayon/dictionary (accountErrorText). */
export const AccountErrorCode = z.enum([
  'email_same',
  'email_change_expired',
  'ssh_key_private',
  'ssh_key_invalid',
  'ssh_key_weak',
  'ssh_key_duplicate',
  'ssh_key_limit',
]);
export type AccountErrorCode = z.infer<typeof AccountErrorCode>;
