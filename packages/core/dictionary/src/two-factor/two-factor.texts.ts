import type { Locale } from '@ayon/types';

// ---- Второй фактор (change add-2fa): экраны кабинета и админки, бот, письмо. Подставляются через at() / twoFactorText().

export const twoFactorTexts = {
  useBackupCode: { ru: 'Использовать резервный код', tg: 'Истифодаи рамзи эҳтиётӣ', en: 'Use a backup code' },
  useAppCode: { ru: 'Ввести код из приложения', tg: 'Ворид кардани рамз аз барнома', en: 'Enter the app code' },
  backupCodeLabel: { ru: 'Резервный код', tg: 'Рамзи эҳтиётӣ', en: 'Backup code' },
  backupCodesTitle: { ru: 'Резервные коды', tg: 'Рамзҳои эҳтиётӣ', en: 'Backup codes' },
  backupCodesLead: { ru: 'Каждый код работает один раз. Сохраните их: они понадобятся, если телефон потеряется. Больше мы их не покажем', tg: 'Ҳар рамз як бор кор мекунад. Онҳоро нигоҳ доред: агар телефон гум шавад, лозим мешаванд. Мо онҳоро дигар нишон намедиҳем', en: 'Each code works once. Save them: you will need them if you lose your phone. We will not show them again' },
  downloadCodes: { ru: 'Скачать коды', tg: 'Боргирии рамзҳо', en: 'Download codes' },
  codesSaved: { ru: 'Я сохранил коды', tg: 'Ман рамзҳоро нигоҳ доштам', en: 'I saved the codes' },
  newBackupCodes: { ru: 'Новые резервные коды', tg: 'Рамзҳои эҳтиётии нав', en: 'New backup codes' },
  newBackupCodesLead: { ru: 'Введите код из приложения. Прежние резервные коды перестанут работать', tg: 'Рамзро аз барнома ворид кунед. Рамзҳои эҳтиётии пешина кор намекунанд', en: 'Enter the app code. Your previous backup codes will stop working' },
  backupCodesLeft: { ru: 'Осталось резервных кодов: {n}', tg: 'Рамзҳои эҳтиётии боқимонда: {n}', en: 'Backup codes left: {n}' },
  backupCodesNone: { ru: 'Резервных кодов нет. Создайте их, чтобы не потерять доступ', tg: 'Рамзи эҳтиётӣ нест. Онҳоро созед, то дастрасиро гум накунед', en: 'No backup codes. Create them so you do not lose access' },
  telegramTitle: { ru: 'Telegram', tg: 'Telegram', en: 'Telegram' },
  telegramLinked: { ru: 'Привязан', tg: 'Пайваст аст', en: 'Linked' },
  telegramNotLinked: { ru: 'Не привязан', tg: 'Пайваст нест', en: 'Not linked' },
  telegramHint: { ru: 'Коды для входа без пароля', tg: 'Рамзҳо барои воридшавӣ бе парол', en: 'Codes to sign in without a password' },
  linkTelegram: { ru: 'Привязать Telegram', tg: 'Пайваст кардани Telegram', en: 'Link Telegram' },
  unlinkTelegram: { ru: 'Отвязать', tg: 'Ҷудо кардан', en: 'Unlink' },
  telegramLinkStarted: { ru: 'Откройте бота и нажмите «Старт». Ссылка действует 15 минут', tg: 'Ботро кушоед ва «Старт»-ро пахш кунед. Пайванд 15 дақиқа амал мекунад', en: 'Open the bot and press “Start”. The link is valid for 15 minutes' },
  telegramGetCode: { ru: 'Получить код в Telegram', tg: 'Гирифтани рамз дар Telegram', en: 'Get a code in Telegram' },
  telegramCodeTitle: { ru: 'Код из Telegram', tg: 'Рамз аз Telegram', en: 'Code from Telegram' },
  telegramCodeLead: { ru: 'Бот прислал 6 цифр. Код действует 5 минут', tg: 'Бот 6 рақам фиристод. Рамз 5 дақиқа амал мекунад', en: 'The bot sent 6 digits. The code is valid for 5 minutes' },
  telegramResend: { ru: 'Отправить код ещё раз', tg: 'Рамзро боз фиристодан', en: 'Send the code again' },
  telegramResendIn: { ru: 'Отправить ещё раз через {s} с', tg: 'Боз фиристодан баъд аз {s} с', en: 'Send again in {s} s' },
  resetTotpTitle: { ru: 'Сбросить двухфакторную защиту', tg: 'Бекор кардани ҳимояи дуомилӣ', en: 'Reset two-factor protection' },
  resetTotpLead: { ru: 'Сделайте это только после проверки личности. Все сессии пользователя закроются, ему придёт письмо', tg: 'Инро танҳо баъд аз санҷиши шахсият иҷро кунед. Ҳамаи сессияҳо баста мешаванд, ба корбар мактуб меояд', en: 'Do this only after verifying identity. All user sessions will close and they will get an email' },
  resetTotpReason: { ru: 'Причина', tg: 'Сабаб', en: 'Reason' },
  resetTotpConfirm: { ru: 'Сбросить защиту', tg: 'Бекор кардани ҳимоя', en: 'Reset protection' },
} as const;

/** Сообщения бота и письмо о сбросе — вне экранов, поэтому отдельной функцией. */
const messages = {
  botLinked: { ru: 'Telegram привязан к AYON cloud. Коды для входа будут приходить сюда', tg: 'Telegram ба AYON cloud пайваст шуд. Рамзҳои воридшавӣ ба ин ҷо меоянд', en: 'Telegram is linked to AYON cloud. Sign-in codes will arrive here' },
  botLinkExpired: { ru: 'Ссылка устарела. Нажмите «Привязать Telegram» в профиле ещё раз', tg: 'Пайванд кӯҳна шуд. Дар профил боз «Пайваст кардани Telegram»-ро пахш кунед', en: 'The link has expired. Press “Link Telegram” in your profile again' },
  botLoginCode: { ru: 'Код для входа в AYON cloud: {code}. Действует 5 минут. Никому его не сообщайте', tg: 'Рамзи воридшавӣ ба AYON cloud: {code}. 5 дақиқа амал мекунад. Онро ба касе нагӯед', en: 'Your AYON cloud sign-in code: {code}. Valid for 5 minutes. Do not share it' },
  resetMailSubject: { ru: 'Двухфакторная защита отключена администратором', tg: 'Ҳимояи дуомилӣ аз ҷониби маъмур хомӯш карда шуд', en: 'Two-factor protection was turned off by an administrator' },
  resetMailBody: { ru: 'Администратор AYON cloud отключил двухфакторную защиту вашего аккаунта и закрыл все сессии. Если вы не просили об этом, срочно напишите в поддержку. Включить защиту снова можно в «Профиль и компания» → «Безопасность»', tg: 'Маъмури AYON cloud ҳимояи дуомилии аккаунти шуморо хомӯш кард ва ҳамаи сессияҳоро баст. Агар шумо инро нахоста бошед, фавран ба дастгирӣ нависед. Ҳимояро дар «Профил ва ширкат» → «Амният» боз фаъол кардан мумкин аст', en: 'An AYON cloud administrator turned off two-factor protection on your account and closed all sessions. If you did not ask for this, contact support right away. You can turn protection back on in “Profile and company” → “Security”' },
  resetMailButton: { ru: 'Открыть профиль', tg: 'Кушодани профил', en: 'Open profile' },
} as const;

export function twoFactorText(key: keyof typeof messages, locale: Locale, vars: Record<string, string> = {}): string {
  return messages[key][locale].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}
