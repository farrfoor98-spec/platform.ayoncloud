import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import { LoginResponse } from '../auth/auth.schemas';
import { BackupCodesBody, BackupCodesDto, ResetTotpBody, TelegramChallengeDto, TelegramLinkDto, TelegramRequestBody, TelegramVerifyBody } from './two-factor.schemas';

/** Маршруты второго фактора (change add-2fa). Webhook бота — вне контракта SDK: его вызывает только Telegram. */
export const twoFactorRoutes = {
  'POST /v1/auth/backup-codes': { body: BackupCodesBody, response: BackupCodesDto },
  'POST /v1/admin/auth/backup-codes': { body: BackupCodesBody, response: BackupCodesDto },
  'POST /v1/auth/telegram/link': { response: TelegramLinkDto },
  'DELETE /v1/auth/telegram/link': { response: z.undefined() },
  'POST /v1/auth/telegram/request': { body: TelegramRequestBody, response: TelegramChallengeDto },
  'POST /v1/auth/telegram/verify': { body: TelegramVerifyBody, response: LoginResponse },
  'POST /v1/admin/users/:id/reset-totp': { params: IdParams, body: ResetTotpBody, response: z.undefined() },
} as const;
