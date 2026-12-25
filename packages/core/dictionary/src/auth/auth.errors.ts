import type { AuthErrorCode, Locale } from '@ayon/types';
import type { Dict } from '../shared';
import { regionErrorText } from '../regions/regions.errors';
import { catalogErrorText } from '../catalog/catalog.errors';
import { orderErrorText } from '../orders/orders.errors';
import { billingErrorText } from '../billing/billing.errors';
import { serviceErrorText } from '../services/services.errors';
import { notificationErrorText } from '../notifications/notifications.errors';
import { accountErrorText } from '../accounts/accounts.errors';
import { accountDocumentErrorText } from '../accounts/account-document.errors';
import { domainErrorText } from '../domains/domains.errors';
import { supportErrorText } from '../support/support.errors';
import { clientErrorText } from '../clients/clients.errors';
import { twoFactorErrorText } from '../two-factor/two-factor.errors';

// ---- Вход и регистрация (change add-auth). Тексты ошибок — точные формулировки из specs.

/** Текст ошибки по коду API. {time} подставляется в otp_resend_wait (м:сс). */
export const authErrorText: Dict<AuthErrorCode> = {
  phone_invalid: { ru: 'Введите номер в формате +992 XX XXX XX XX', tg: 'Рақамро дар шакли +992 XX XXX XX XX ворид кунед', en: 'Enter the number as +992 XX XXX XX XX' },
  otp_resend_wait: { ru: 'Отправить код повторно можно через {time}', tg: 'Рамзро такроран пас аз {time} фиристодан мумкин аст', en: 'You can resend the code in {time}' },
  otp_rate_limited: { ru: 'Слишком много попыток. Попробуйте через час', tg: 'Кӯшишҳо аз ҳад зиёданд. Пас аз як соат кӯшиш кунед', en: 'Too many attempts. Try again in an hour' },
  otp_invalid: { ru: 'Неверный код', tg: 'Рамз нодуруст аст', en: 'Wrong code' },
  otp_expired: { ru: 'Код больше не действует. Запросите новый', tg: 'Рамз дигар эътибор надорад. Рамзи навро дархост кунед', en: 'This code is no longer valid. Request a new one' },
  phone_registered: { ru: 'Этот номер уже зарегистрирован. Войдите или восстановите пароль', tg: 'Ин рақам аллакай сабт шудааст. Ворид шавед ё паролро барқарор кунед', en: 'This number is already registered. Sign in or reset your password' },
  registration_expired: { ru: 'Время на регистрацию истекло. Подтвердите номер ещё раз', tg: 'Вақти бақайдгирӣ гузашт. Рақамро бори дигар тасдиқ кунед', en: 'Registration time is over. Confirm your number again' },
  reset_expired: { ru: 'Время на восстановление истекло. Подтвердите номер ещё раз', tg: 'Вақти барқарорсозӣ гузашт. Рақамро бори дигар тасдиқ кунед', en: 'Reset time is over. Confirm your number again' },
  email_taken: { ru: 'Этот email уже используется', tg: 'Ин email аллакай истифода мешавад', en: 'This email is already in use' },
  email_invalid: { ru: 'Введите email в формате name@example.tj', tg: 'Email-ро дар шакли name@example.tj ворид кунед', en: 'Enter an email like name@example.tj' },
  field_required: { ru: 'Заполните поле', tg: 'Майдонро пур кунед', en: 'Fill in this field' },
  underage: { ru: 'Регистрация доступна с 18 лет', tg: 'Бақайдгирӣ аз 18-солагӣ дастрас аст', en: 'You must be 18 or older to register' },
  passport_number_invalid: { ru: 'Номер паспорта — 9 цифр или буква и 8 цифр, например A01234567', tg: 'Рақами шиноснома — 9 рақам ё ҳарф ва 8 рақам, масалан A01234567', en: 'Passport number: 9 digits, or a letter and 8 digits, e.g. A01234567' },
  tax_id_invalid: { ru: 'ИНН должен состоять из 9 цифр', tg: 'РМА бояд аз 9 рақам иборат бошад', en: 'Tax ID must have 9 digits' },
  terms_required: { ru: 'Примите договор оферты, чтобы продолжить', tg: 'Барои идома шартномаи офертаро қабул кунед', en: 'Accept the offer agreement to continue' },
  password_too_short: { ru: 'Пароль должен быть не короче 12 символов', tg: 'Парол бояд на камтар аз 12 аломат бошад', en: 'Password must be at least 12 characters' },
  password_same: { ru: 'Новый пароль должен отличаться от временного', tg: 'Пароли нав бояд аз пароли муваққатӣ фарқ кунад', en: 'The new password must differ from the temporary one' },
  password_wrong: { ru: 'Неверный текущий пароль', tg: 'Пароли ҷорӣ нодуруст аст', en: 'Current password is wrong' },
  invalid_credentials: { ru: 'Неверный телефон, email или пароль', tg: 'Телефон, email ё парол нодуруст аст', en: 'Wrong phone, email or password' },
  staff_invalid_credentials: { ru: 'Неверный email или пароль', tg: 'Email ё парол нодуруст аст', en: 'Wrong email or password' },
  login_locked: { ru: 'Слишком много попыток. Попробуйте через 15 минут', tg: 'Кӯшишҳо аз ҳад зиёданд. Пас аз 15 дақиқа кӯшиш кунед', en: 'Too many attempts. Try again in 15 minutes' },
  user_blocked: { ru: 'Вход заблокирован. Обратитесь в поддержку', tg: 'Даромад баста шудааст. Ба дастгирӣ муроҷиат кунед', en: 'Sign-in is blocked. Contact support' },
  staff_blocked: { ru: 'Вход заблокирован. Обратитесь к администратору', tg: 'Даромад баста шудааст. Ба администратор муроҷиат кунед', en: 'Sign-in is blocked. Contact an administrator' },
  totp_invalid: { ru: 'Код не подошёл. Проверьте время на телефоне и введите новый код', tg: 'Рамз мувофиқ наомад. Вақтро дар телефон санҷед ва рамзи навро ворид кунед', en: 'The code did not match. Check the time on your phone and enter a new code' },
  totp_required: { ru: 'Введите код из приложения', tg: 'Рамзро аз барнома ворид кунед', en: 'Enter the code from the app' },
  validation_failed: { ru: 'Проверьте поля формы', tg: 'Майдонҳои шаклро санҷед', en: 'Check the form fields' },
  conflict: { ru: 'Действие сейчас невозможно', tg: 'Амал ҳоло имконнопазир аст', en: 'This action is not possible right now' },
  account_not_approved: { ru: 'Заказ доступен после проверки данных', tg: 'Фармоиш пас аз санҷиши маълумот дастрас мешавад', en: 'Ordering is available once your details are verified' },
  review_already_decided: { ru: 'Решение по этому клиенту уже принято', tg: 'Дар бораи ин мизоҷ аллакай қарор қабул шудааст', en: 'A decision on this client has already been made' },
  review_comment_required: { ru: 'Напишите клиенту, что исправить (не короче 10 символов)', tg: 'Ба мизоҷ нависед, ки чиро ислоҳ кунад (на камтар аз 10 аломат)', en: 'Tell the client what to fix (at least 10 characters)' },
  profile_locked: { ru: 'Данные сейчас на проверке, изменить их нельзя', tg: 'Маълумот ҳоло дар санҷиш аст, тағйир додан мумкин нест', en: 'Your details are being checked and cannot be changed now' },
  last_admin: { ru: 'Нельзя заблокировать последнего администратора', tg: 'Администратори охиринро бастан мумкин нест', en: 'You cannot block the last administrator' },
  unauthenticated: { ru: 'Войдите, чтобы продолжить', tg: 'Барои идома ворид шавед', en: 'Sign in to continue' },
  forbidden: { ru: 'Недостаточно прав', tg: 'Ҳуқуқ нокифоя аст', en: 'Not enough permissions' },
  not_found: { ru: 'Не найдено', tg: 'Ёфт нашуд', en: 'Not found' },
};

/** Ошибка по коду (вход, модерация, регионы, каталог, заказ); неизвестный код — общий текст. */
export function authError(code: string, locale: Locale, vars: Record<string, string> = {}): string {
  const entry = ({ ...authErrorText, ...regionErrorText, ...catalogErrorText, ...orderErrorText, ...billingErrorText, ...serviceErrorText, ...notificationErrorText, ...accountErrorText, ...accountDocumentErrorText, ...domainErrorText, ...supportErrorText, ...clientErrorText, ...twoFactorErrorText } as Record<string, Record<Locale, string>>)[code];
  const text = entry ? entry[locale] : { ru: 'Что-то пошло не так. Попробуйте ещё раз', tg: 'Хатое рух дод. Бори дигар кӯшиш кунед', en: 'Something went wrong. Try again' }[locale];
  return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}
