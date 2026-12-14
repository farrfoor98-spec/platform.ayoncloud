import type { TwoFactorErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Второй фактор (change add-2fa). Тексты — из specs/two-factor.

export const twoFactorErrorText: Dict<TwoFactorErrorCode> = {
  challenge_expired: { ru: 'Время на ввод кода вышло. Войдите снова', tg: 'Вақти ворид кардани рамз гузашт. Аз нав ворид шавед', en: 'Time to enter the code is up. Sign in again' },
  backup_code_used: { ru: 'Этот код уже использован', tg: 'Ин рамз аллакай истифода шудааст', en: 'This code has already been used' },
  totp_not_enabled: { ru: 'Сначала включите двухфакторную защиту', tg: 'Аввал ҳимояи дуомилиро фаъол кунед', en: 'Turn on two-factor protection first' },
  telegram_not_linked: { ru: 'Telegram не привязан. Войдите по паролю и привяжите его в профиле', tg: 'Telegram пайваст нест. Бо парол ворид шавед ва онро дар профил пайваст кунед', en: 'Telegram is not linked. Sign in with your password and link it in your profile' },
  telegram_code_too_soon: { ru: 'Новый код можно запросить через минуту', tg: 'Рамзи навро баъд аз як дақиқа дархост кардан мумкин аст', en: 'You can request a new code in a minute' },
  telegram_code_invalid: { ru: 'Код не подошёл', tg: 'Рамз мувофиқ наомад', en: 'The code did not match' },
  telegram_code_attempts: { ru: 'Слишком много попыток. Запросите новый код', tg: 'Кӯшишҳо аз ҳад зиёданд. Рамзи нав дархост кунед', en: 'Too many attempts. Request a new code' },
  telegram_code_expired: { ru: 'Код устарел. Запросите новый код', tg: 'Рамз кӯҳна шуд. Рамзи нав дархост кунед', en: 'The code has expired. Request a new code' },
  telegram_unavailable: { ru: 'Telegram сейчас недоступен. Войдите по паролю', tg: 'Telegram ҳоло дастрас нест. Бо парол ворид шавед', en: 'Telegram is unavailable right now. Sign in with your password' },
};
