const MIN_MS = 60_000;

// ---- Второй фактор (change add-2fa, spec two-factor)

/** Резервные коды: 10 штук вида xxxxx-xxxxx из алфавита без похожих знаков. */
export const BACKUP_CODES = { count: 10, groupLength: 5, alphabet: '23456789abcdefghjkmnpqrstuvwxyz' } as const;

/** Код входа из Telegram: 6 цифр, 5 минут, 5 попыток, не чаще раза в минуту. Ссылка привязки — 15 минут. */
export const TELEGRAM_LOGIN = { codeLength: 6, ttlMs: 5 * MIN_MS, maxAttempts: 5, resendMs: MIN_MS } as const;
export const TELEGRAM_LINK_TTL_MS = 15 * MIN_MS;

/** Окно проверки кода из приложения: ±1 шаг по 30 секунд. */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_WINDOW_STEPS = 1;
