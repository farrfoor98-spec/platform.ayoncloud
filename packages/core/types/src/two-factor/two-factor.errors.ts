import { z } from 'zod';

/** Коды ошибок второго фактора (change add-2fa). Текст — в @ayon/dictionary (twoFactorErrorText). */
export const TwoFactorErrorCode = z.enum([
  'challenge_expired',
  'backup_code_used',
  'totp_not_enabled',
  'telegram_not_linked',
  'telegram_code_too_soon',
  'telegram_code_invalid',
  'telegram_code_attempts',
  'telegram_code_expired',
  'telegram_unavailable',
]);
export type TwoFactorErrorCode = z.infer<typeof TwoFactorErrorCode>;
