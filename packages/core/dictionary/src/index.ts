/**
 * Подписи для перечислений на трёх языках. Один источник для кабинета, админки, писем и Telegram.
 * Тип Record<Enum, …> не даст забыть перевод при добавлении нового статуса.
 */
import type { Locale, ServiceStatus, RegionStatus, OrderStatus, AuthErrorCode, StaffRole, AccountReviewStatus } from '@ayon/types';

type Dict<K extends string> = Record<K, Record<Locale, string>>;

export const serviceStatusLabel: Dict<ServiceStatus> = {
  pending: { ru: 'Ожидает выдачи', tg: 'Интизори додан', en: 'Pending' },
  provisioning: { ru: 'Устанавливается', tg: 'Насб мешавад', en: 'Provisioning' },
  active: { ru: 'Работает', tg: 'Кор мекунад', en: 'Running' },
  suspended: { ru: 'Приостановлен', tg: 'Боздошта шуд', en: 'Suspended' },
  terminated: { ru: 'Удалён', tg: 'Нест карда шуд', en: 'Terminated' },
  failed: { ru: 'Ошибка выдачи', tg: 'Хатои додан', en: 'Provisioning failed' },
};

export const regionStatusLabel: Dict<RegionStatus> = {
  live: { ru: 'Работает', tg: 'Кор мекунад', en: 'Live' },
  build: { ru: 'Строится', tg: 'Сохта мешавад', en: 'Coming soon' },
  plan: { ru: 'Планируется', tg: 'Ба нақша гирифта шудааст', en: 'Planned' },
  off: { ru: 'Скрыт', tg: 'Пинҳон', en: 'Hidden' },
};

export const orderStatusLabel: Dict<OrderStatus> = {
  draft: { ru: 'Черновик', tg: 'Сиёҳнавис', en: 'Draft' },
  awaiting_payment: { ru: 'Ждёт оплаты', tg: 'Интизори пардохт', en: 'Awaiting payment' },
  paid: { ru: 'Оплачен', tg: 'Пардохт шуд', en: 'Paid' },
  provisioning: { ru: 'Выдаётся', tg: 'Дода мешавад', en: 'Provisioning' },
  completed: { ru: 'Выполнен', tg: 'Иҷро шуд', en: 'Completed' },
  cancelled: { ru: 'Отменён', tg: 'Бекор шуд', en: 'Cancelled' },
  refunded: { ru: 'Возвращён', tg: 'Баргардонида шуд', en: 'Refunded' },
};

export function label<K extends string>(dict: Dict<K>, key: K, locale: Locale): string {
  return dict[key][locale];
}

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
  totp_invalid: { ru: 'Неверный код из приложения', tg: 'Рамзи барнома нодуруст аст', en: 'Wrong code from the app' },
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

/** Ошибка по коду; неизвестный код — общий текст. */
export function authError(code: string, locale: Locale, vars: Record<string, string> = {}): string {
  const entry = (authErrorText as Record<string, Record<Locale, string>>)[code];
  const text = entry ? entry[locale] : { ru: 'Что-то пошло не так. Попробуйте ещё раз', tg: 'Хатое рух дод. Бори дигар кӯшиш кунед', en: 'Something went wrong. Try again' }[locale];
  return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

const authTexts = {
  brand: { ru: 'AYON cloud', tg: 'AYON cloud', en: 'AYON cloud' },
  loginTitle: { ru: 'Вход в кабинет', tg: 'Воридшавӣ ба кабинет', en: 'Sign in' },
  noAccount: { ru: 'Нет аккаунта?', tg: 'Аккаунт надоред?', en: 'No account?' },
  register: { ru: 'Зарегистрироваться', tg: 'Бақайдгирӣ', en: 'Sign up' },
  loginField: { ru: 'Электронная почта или телефон', tg: 'Почтаи электронӣ ё телефон', en: 'Email or phone' },
  password: { ru: 'Пароль', tg: 'Парол', en: 'Password' },
  passwordHint: { ru: 'Не короче 12 символов', tg: 'На камтар аз 12 аломат', en: 'At least 12 characters' },
  forgotPassword: { ru: 'Забыли пароль?', tg: 'Паролро фаромӯш кардед?', en: 'Forgot password?' },
  rememberDevice: { ru: 'Запомнить это устройство', tg: 'Ин дастгоҳро дар хотир нигоҳ доред', en: 'Remember this device' },
  signIn: { ru: 'Войти', tg: 'Ворид шудан', en: 'Sign in' },
  signingIn: { ru: 'Входим…', tg: 'Ворид мешавем…', en: 'Signing in…' },
  welcomeBack: { ru: 'С возвращением', tg: 'Хуш омадед', en: 'Welcome back' },
  sideNote: { ru: 'Дата-центр в Душанбе, скоро — в регионах. Официальная регистрация .tj и инженеры, которые отвечают на русском и таджикском.', tg: 'Маркази додаҳо дар Душанбе, ба наздикӣ — дар вилоятҳо. Бақайдгирии расмии .tj ва муҳандисоне, ки ба забонҳои русӣ ва тоҷикӣ ҷавоб медиҳанд.', en: 'A data center in Dushanbe, regions coming soon. Official .tj registration and engineers who answer in Russian and Tajik.' },
  registerSide: { ru: 'Серверы и домены рядом с вашими клиентами', tg: 'Серверҳо ва доменҳо дар наздикии мизоҷони шумо', en: 'Servers and domains close to your customers' },
  totpTitle: { ru: 'Код из приложения', tg: 'Рамз аз барнома', en: 'Code from the app' },
  totpLead: { ru: 'Откройте приложение-аутентификатор и введите 6-значный код', tg: 'Барномаи аутентификаторро кушоед ва рамзи 6-рақамаро ворид кунед', en: 'Open your authenticator app and enter the 6-digit code' },
  totpCode: { ru: 'Код', tg: 'Рамз', en: 'Code' },
  confirm: { ru: 'Подтвердить', tg: 'Тасдиқ кардан', en: 'Confirm' },
  back: { ru: 'Назад', tg: 'Бозгашт', en: 'Back' },
  registerTitle: { ru: 'Создайте аккаунт', tg: 'Аккаунт созед', en: 'Create an account' },
  haveAccount: { ru: 'Уже есть?', tg: 'Аллакай доред?', en: 'Already have one?' },
  phone: { ru: 'Телефон', tg: 'Телефон', en: 'Phone' },
  getCode: { ru: 'Получить код', tg: 'Гирифтани рамз', en: 'Get code' },
  sending: { ru: 'Отправляем…', tg: 'Мефиристем…', en: 'Sending…' },
  smsCode: { ru: 'Код из SMS', tg: 'Рамз аз SMS', en: 'SMS code' },
  smsOtpMessage: { ru: 'AYON: код {code}. Никому его не сообщайте.', tg: 'AYON: рамз {code}. Онро ба касе нагӯед.', en: 'AYON: code {code}. Do not share it with anyone.' },
  codeSentTo: { ru: 'Мы отправили код на {phone}', tg: 'Мо рамзро ба {phone} фиристодем', en: 'We sent a code to {phone}' },
  resend: { ru: 'Отправить ещё раз', tg: 'Боз фиристодан', en: 'Send again' },
  changeNumber: { ru: 'Изменить номер', tg: 'Тағйир додани рақам', en: 'Change number' },
  devCodeHint: { ru: 'Разработка: подходит код 000000', tg: 'Таҳия: рамзи 000000 мувофиқ аст', en: 'Development: code 000000 works' },
  privatePerson: { ru: 'Частное лицо', tg: 'Шахси воқеӣ', en: 'Private person' },
  company: { ru: 'Компания', tg: 'Ширкат', en: 'Company' },
  accountType: { ru: 'Тип аккаунта', tg: 'Навъи аккаунт', en: 'Account type' },
  fullName: { ru: 'Имя и фамилия', tg: 'Ном ва насаб', en: 'Full name' },
  contactName: { ru: 'Контактное лицо: имя и фамилия', tg: 'Шахси тамос: ном ва насаб', en: 'Contact person: full name' },
  email: { ru: 'Электронная почта', tg: 'Почтаи электронӣ', en: 'Email' },
  passportNumber: { ru: 'Серия и номер паспорта', tg: 'Силсила ва рақами шиноснома', en: 'Passport series and number' },
  passportIssuedBy: { ru: 'Кем выдан', tg: 'Аз ҷониби кӣ дода шудааст', en: 'Issued by' },
  passportIssuedAt: { ru: 'Дата выдачи', tg: 'Санаи додан', en: 'Date of issue' },
  birthDate: { ru: 'Дата рождения', tg: 'Санаи таваллуд', en: 'Date of birth' },
  companyName: { ru: 'Название компании', tg: 'Номи ширкат', en: 'Company name' },
  taxId: { ru: 'ИНН', tg: 'РМА', en: 'Tax ID' },
  legalAddress: { ru: 'Юридический адрес', tg: 'Суроғаи ҳуқуқӣ', en: 'Legal address' },
  acceptTerms: { ru: 'Принимаю договор оферты и политику конфиденциальности', tg: 'Шартномаи оферта ва сиёсати махфиятро қабул мекунам', en: 'I accept the offer agreement and privacy policy' },
  createAccount: { ru: 'Создать аккаунт', tg: 'Сохтани аккаунт', en: 'Create account' },
  creating: { ru: 'Создаём…', tg: 'Месозем…', en: 'Creating…' },
  twoFactorTitle: { ru: 'Двухфакторная защита', tg: 'Ҳимояи дуомилӣ', en: 'Two-factor protection' },
  twoFactorLead: { ru: 'Код из приложения при каждом входе. Можно включить позже в «Профиль и компания».', tg: 'Рамз аз барнома ҳангоми ҳар воридшавӣ. Метавонед баъдтар дар «Профил ва ширкат» фаъол кунед.', en: 'A code from the app at every sign-in. You can turn it on later in “Profile and company”.' },
  twoFactorScan: { ru: 'Отсканируйте QR-код в приложении-аутентификаторе (Google Authenticator, 1Password и др.) или введите ключ вручную.', tg: 'QR-рамзро дар барномаи аутентификатор скан кунед ё калидро дастӣ ворид кунед.', en: 'Scan the QR code in an authenticator app (Google Authenticator, 1Password, etc.) or enter the key manually.' },
  enable: { ru: 'Включить', tg: 'Фаъол кардан', en: 'Turn on' },
  skip: { ru: 'Пропустить', tg: 'Гузаронидан', en: 'Skip' },
  enabled: { ru: 'Включена', tg: 'Фаъол', en: 'On' },
  disabled: { ru: 'Выключена', tg: 'Ғайрифаъол', en: 'Off' },
  disable: { ru: 'Выключить', tg: 'Хомӯш кардан', en: 'Turn off' },
  configure: { ru: 'Настроить', tg: 'Танзим кардан', en: 'Set up' },
  resetTitle: { ru: 'Восстановление пароля', tg: 'Барқарорсозии парол', en: 'Reset password' },
  resetLead: { ru: 'Подтвердите номер, привязанный к аккаунту, и задайте новый пароль', tg: 'Рақами ба аккаунт пайвастро тасдиқ кунед ва пароли нав гузоред', en: 'Confirm the number linked to your account and set a new password' },
  newPassword: { ru: 'Новый пароль', tg: 'Пароли нав', en: 'New password' },
  currentPassword: { ru: 'Текущий пароль', tg: 'Пароли ҷорӣ', en: 'Current password' },
  savePassword: { ru: 'Сохранить пароль', tg: 'Нигоҳ доштани парол', en: 'Save password' },
  passwordChanged: { ru: 'Пароль изменён. Войдите с новым паролем', tg: 'Парол иваз шуд. Бо пароли нав ворид шавед', en: 'Password changed. Sign in with the new password' },
  passwordChangedAgo: { ru: 'Изменён {ago}', tg: 'Иваз шуд {ago}', en: 'Changed {ago}' },
  change: { ru: 'Сменить', tg: 'Иваз кардан', en: 'Change' },
  security: { ru: 'Безопасность', tg: 'Амният', en: 'Security' },
  twoFactorRowHint: { ru: 'Код из приложения при каждом входе', tg: 'Рамз аз барнома ҳангоми ҳар воридшавӣ', en: 'A code from the app at every sign-in' },
  mainMenu: { ru: 'Главное меню', tg: 'Менюи асосӣ', en: 'Main menu' },
  settingsMenu: { ru: 'Настройки', tg: 'Танзимот', en: 'Settings' },
  accountingMenu: { ru: 'Учёт', tg: 'Ҳисобдорӣ', en: 'Records' },
  staffTeam: { ru: '{role}, команда AYON', tg: '{role}, дастаи AYON', en: '{role}, AYON team' },
  greetingMorning: { ru: 'Доброе утро, {name}', tg: 'Субҳ ба хайр, {name}', en: 'Good morning, {name}' },
  greetingDay: { ru: 'Добрый день, {name}', tg: 'Рӯз ба хайр, {name}', en: 'Good afternoon, {name}' },
  greetingEvening: { ru: 'Добрый вечер, {name}', tg: 'Шом ба хайр, {name}', en: 'Good evening, {name}' },
  overviewLead: { ru: 'Здесь появятся ваши серверы, домены и счета.', tg: 'Дар ин ҷо серверҳо, доменҳо ва ҳисобҳои шумо пайдо мешаванд.', en: 'Your servers, domains and invoices will appear here.' },
  servicesTitle: { ru: 'Ваши услуги', tg: 'Хизматрасониҳои шумо', en: 'Your services' },
  servicesEmpty: { ru: 'Услуг пока нет', tg: 'Ҳоло хизматрасонӣ нест', en: 'No services yet' },
  servicesEmptyLead: { ru: 'Заказанные серверы и домены будут в этом списке.', tg: 'Серверҳо ва доменҳои фармоишдода дар ин рӯйхат мешаванд.', en: 'Servers and domains you order will be listed here.' },
  datacentersTitle: { ru: 'Дата-центры', tg: 'Маркази додаҳо', en: 'Data centers' },
  datacentersLead: { ru: 'Серверы — в Душанбе. Худжанд откроется следующим', tg: 'Серверҳо — дар Душанбе. Хуҷанд навбатӣ кушода мешавад', en: 'Servers are in Dushanbe. Khujand opens next' },
  overview: { ru: 'Обзор', tg: 'Шарҳ', en: 'Overview' },
  profileTitle: { ru: 'Профиль и компания', tg: 'Профил ва ширкат', en: 'Profile and company' },
  profileLead: { ru: 'Данные аккаунта, реквизиты и безопасность', tg: 'Маълумоти аккаунт, реквизитҳо ва амният', en: 'Account details, billing info and security' },
  personalData: { ru: 'Личные данные', tg: 'Маълумоти шахсӣ', en: 'Personal details' },
  logout: { ru: 'Выйти', tg: 'Баромадан', en: 'Sign out' },
  cancel: { ru: 'Отмена', tg: 'Бекор кардан', en: 'Cancel' },
  save: { ru: 'Сохранить', tg: 'Нигоҳ доштан', en: 'Save' },
  // --- админка
  adminLoginTitle: { ru: 'Вход в админку', tg: 'Воридшавӣ ба панели идоракунӣ', en: 'Admin sign-in' },
  setNewPasswordTitle: { ru: 'Задайте новый пароль', tg: 'Пароли нав гузоред', en: 'Set a new password' },
  setNewPasswordLead: { ru: 'Вы вошли с временным паролем. Придумайте свой — не короче 12 символов.', tg: 'Шумо бо пароли муваққатӣ ворид шудед. Пароли худро гузоред — на камтар аз 12 аломат.', en: 'You signed in with a temporary password. Choose your own — at least 12 characters.' },
  enrollTitle: { ru: 'Подключите приложение-аутентификатор', tg: 'Барномаи аутентификаторро пайваст кунед', en: 'Connect an authenticator app' },
  staffTitle: { ru: 'Сотрудники', tg: 'Кормандон', en: 'Staff' },
  staffEmpty: { ru: 'Сотрудников пока нет', tg: 'Ҳоло корманд нест', en: 'No staff yet' },
  addStaff: { ru: 'Добавить сотрудника', tg: 'Илова кардани корманд', en: 'Add staff member' },
  role: { ru: 'Роль', tg: 'Нақш', en: 'Role' },
  tempPassword: { ru: 'Временный пароль', tg: 'Пароли муваққатӣ', en: 'Temporary password' },
  resetPassword: { ru: 'Сбросить пароль', tg: 'Аз нав танзим кардани парол', en: 'Reset password' },
  resetTotp: { ru: 'Сбросить 2FA', tg: 'Аз нав танзим кардани 2FA', en: 'Reset 2FA' },
  block: { ru: 'Заблокировать', tg: 'Бастан', en: 'Block' },
  unblock: { ru: 'Разблокировать', tg: 'Кушодан', en: 'Unblock' },
  blocked: { ru: 'Заблокирован', tg: 'Баста шуд', en: 'Blocked' },
  active: { ru: 'Активен', tg: 'Фаъол', en: 'Active' },
  clientsTitle: { ru: 'Клиенты', tg: 'Мизоҷон', en: 'Clients' },
  clientsEmpty: { ru: 'Клиенты не найдены', tg: 'Мизоҷон ёфт нашуданд', en: 'No clients found' },
  searchClients: { ru: 'Телефон, email или имя', tg: 'Телефон, email ё ном', en: 'Phone, email or name' },
  search: { ru: 'Найти', tg: 'Ёфтан', en: 'Search' },
  // --- модерация аккаунтов
  smsReviewReturned: { ru: 'AYON: проверьте данные в личном кабинете.', tg: 'AYON: маълумотро дар кабинети шахсӣ санҷед.', en: 'AYON: please check your details in your account.' },
  reviewPendingBanner: { ru: 'Данные на проверке. Заказ услуг станет доступен после проверки', tg: 'Маълумот дар санҷиш аст. Фармоиши хизматрасонӣ пас аз санҷиш дастрас мешавад', en: 'Your details are being checked. You can order services once they are verified' },
  reviewReturnedBanner: { ru: 'Нужно исправить данные', tg: 'Маълумотро ислоҳ кардан лозим аст', en: 'Please fix your details' },
  reviewReturnedLead: { ru: 'Комментарий модератора:', tg: 'Шарҳи модератор:', en: 'Moderator comment:' },
  fixData: { ru: 'Исправить данные', tg: 'Ислоҳ кардани маълумот', en: 'Fix details' },
  submitForReview: { ru: 'Отправить на проверку', tg: 'Барои санҷиш фиристодан', en: 'Submit for review' },
  submittedForReview: { ru: 'Данные отправлены на проверку', tg: 'Маълумот барои санҷиш фиристода шуд', en: 'Details submitted for review' },
  saved: { ru: 'Сохранено', tg: 'Нигоҳ дошта шуд', en: 'Saved' },
  accountData: { ru: 'Данные аккаунта', tg: 'Маълумоти аккаунт', en: 'Account details' },
  reviewsTitle: { ru: 'Проверка клиентов', tg: 'Санҷиши мизоҷон', en: 'Client review' },
  reviewsLead: { ru: 'Новые и исправленные данные клиентов — сначала самые давние', tg: 'Маълумоти нав ва ислоҳшудаи мизоҷон — аввал кӯҳнатаринҳо', en: 'New and corrected client details, oldest first' },
  reviewsEmpty: { ru: 'Новых клиентов на проверке нет', tg: 'Мизоҷони нав дар санҷиш нестанд', en: 'No clients waiting for review' },
  submittedAt: { ru: 'Отправлено', tg: 'Фиристода шуд', en: 'Submitted' },
  approve: { ru: 'Одобрить', tg: 'Тасдиқ кардан', en: 'Approve' },
  returnForFix: { ru: 'Вернуть на исправление', tg: 'Барои ислоҳ баргардондан', en: 'Return for correction' },
  reviewComment: { ru: 'Что исправить', tg: 'Чиро ислоҳ кардан лозим', en: 'What to fix' },
  open: { ru: 'Открыть', tg: 'Кушодан', en: 'Open' },
  owner: { ru: 'Владелец', tg: 'Соҳиб', en: 'Owner' },
  reviewStatus: { ru: 'Проверка', tg: 'Санҷиш', en: 'Review' },
} satisfies Record<string, Record<Locale, string>>;

export type AuthTextKey = keyof typeof authTexts;
export const authText: Record<AuthTextKey, Record<Locale, string>> = authTexts;

/** Подпись экрана входа/регистрации с подстановкой {переменных}. */
export function at(key: AuthTextKey, locale: Locale, vars: Record<string, string> = {}): string {
  return authText[key][locale].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

export const staffRoleLabel: Dict<StaffRole> = {
  engineer: { ru: 'Инженер', tg: 'Муҳандис', en: 'Engineer' },
  accountant: { ru: 'Бухгалтер', tg: 'Муҳосиб', en: 'Accountant' },
  moderator: { ru: 'Модератор', tg: 'Модератор', en: 'Moderator' },
  admin: { ru: 'Администратор', tg: 'Администратор', en: 'Administrator' },
};

export const accountReviewStatusLabel: Dict<AccountReviewStatus> = {
  pending: { ru: 'На проверке', tg: 'Дар санҷиш', en: 'Under review' },
  returned: { ru: 'Нужно исправить', tg: 'Ислоҳ лозим', en: 'Needs changes' },
  approved: { ru: 'Проверен', tg: 'Санҷида шуд', en: 'Verified' },
};
