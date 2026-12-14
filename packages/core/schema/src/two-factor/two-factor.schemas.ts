import { z } from 'zod';

// ---- Второй фактор (change add-2fa, spec two-factor)

/** Резервные коды показываются один раз — в ответе включения, перевыпуска и первого подключения сотрудника. */
export const BackupCodesDto = z.object({ backupCodes: z.array(z.string()) });
/** Перевыпуск резервных кодов — только с текущим кодом из приложения. */
export const BackupCodesBody = z.object({ code: z.string().max(10) });

export const TelegramLinkDto = z.object({ url: z.string() });
export const TelegramRequestBody = z.object({ login: z.string().max(200) });
export const TelegramChallengeDto = z.object({ challengeId: z.string().uuid() });
export const TelegramVerifyBody = z.object({ challengeId: z.string().uuid(), code: z.string().max(10), remember: z.boolean().default(false) });

/** Сброс администратором: причина 3–300 символов проверяется правилом restrictReason; здесь — только верхний предел тела. */
export const ResetTotpBody = z.object({ reason: z.string().max(1200) });
