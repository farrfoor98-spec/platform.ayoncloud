import type { DnsRecordInvalidReason, DomainErrorCode, RegistrantField } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Домены и DNS (change add-domain-ordering). Тексты — точные формулировки из specs/domains.

export const domainErrorText: Dict<DomainErrorCode> = {
  domain_name_invalid: {
    ru: 'Имя может содержать латинские буквы, цифры и дефис, но не начинаться и не заканчиваться дефисом',
    tg: 'Ном метавонад ҳарфҳои лотинӣ, рақамҳо ва дефис дошта бошад, вале бо дефис сар ё анҷом наёбад',
    en: 'A name may contain Latin letters, digits and hyphens, but cannot start or end with a hyphen',
  },
  domain_zone_unsupported: { ru: 'Мы регистрируем домены в зонах .tj и .com.tj', tg: 'Мо доменҳоро дар минтақаҳои .tj ва .com.tj сабт мекунем', en: 'We register domains in the .tj and .com.tj zones' },
  domain_search_limited: { ru: 'Слишком много проверок. Попробуйте через минуту', tg: 'Санҷишҳо хеле зиёданд. Пас аз як дақиқа кӯшиш кунед', en: 'Too many checks. Try again in a minute' },
  domain_taken: { ru: 'Это имя только что заняли. Выберите другое', tg: 'Ин номро ҳозир гирифтанд. Номи дигарро интихоб кунед', en: 'This name was just taken. Choose another one' },
  registrant_incomplete: { ru: 'Заполните данные владельца в профиле — они нужны для регистрации домена', tg: 'Маълумоти соҳибро дар профил пур кунед — он барои сабти домен лозим аст', en: 'Fill in the owner details in your profile — they are needed to register a domain' },
  domain_not_renewable: { ru: 'Этот домен нельзя продлить', tg: 'Ин доменро тамдид кардан мумкин нест', en: 'This domain cannot be renewed' },
  domain_not_expired: { ru: 'Удалить из реестра можно только истёкший домен', tg: 'Танҳо домени мӯҳлаташ гузаштаро аз феҳрист хориҷ кардан мумкин аст', en: 'Only an expired domain can be deleted from the registry' },
  domain_expiry_invalid: { ru: 'Дата должна быть позже текущей даты окончания', tg: 'Сана бояд аз санаи ҷории анҷом дертар бошад', en: 'The date must be later than the current expiry date' },
  dns_record_invalid: { ru: 'Проверьте запись', tg: 'Сабтро санҷед', en: 'Check the record' },
  dns_external_ns: { ru: 'Домен использует ваши серверы имён — записи управляются там', tg: 'Домен серверҳои номҳои шуморо истифода мебарад — сабтҳо дар он ҷо идора мешаванд', en: 'The domain uses your own name servers — records are managed there' },
  dns_not_ready: { ru: 'Записи станут доступны после регистрации', tg: 'Сабтҳо пас аз сабти домен дастрас мешаванд', en: 'Records will be available after registration' },
  dns_nameservers_invalid: { ru: 'Укажите от 2 до 4 серверов имён', tg: 'Аз 2 то 4 сервери номҳоро нишон диҳед', en: 'Enter 2 to 4 name servers' },
  task_already_done: { ru: 'Задача уже выполнена', tg: 'Вазифа аллакай иҷро шудааст', en: 'The task is already done' },
};

/** Текст у поля по details.reason ошибки dns_record_invalid. */
export const dnsRecordReasonText: Dict<DnsRecordInvalidReason> = {
  name: { ru: 'Имя — @ или поддомен из латинских букв, цифр, дефиса и точек', tg: 'Ном — @ ё зердомен аз ҳарфҳои лотинӣ, рақамҳо, дефис ва нуқтаҳо', en: 'The name is @ or a subdomain of Latin letters, digits, hyphens and dots' },
  value: { ru: 'Заполните поле', tg: 'Майдонро пур кунед', en: 'Fill in this field' },
  ipv4: { ru: 'Введите IPv4-адрес, например 203.0.113.10', tg: 'Суроғаи IPv4 ворид кунед, масалан 203.0.113.10', en: 'Enter an IPv4 address, e.g. 203.0.113.10' },
  ipv6: { ru: 'Введите IPv6-адрес, например 2001:db8::1', tg: 'Суроғаи IPv6 ворид кунед, масалан 2001:db8::1', en: 'Enter an IPv6 address, e.g. 2001:db8::1' },
  hostname: { ru: 'Введите имя хоста, например mail.example.tj', tg: 'Номи хостро ворид кунед, масалан mail.example.tj', en: 'Enter a host name, e.g. mail.example.tj' },
  cname_root: { ru: 'CNAME нельзя создать для корня домена. Используйте запись A', tg: 'CNAME-ро барои решаи домен сохтан мумкин нест. Сабти A-ро истифода баред', en: 'A CNAME cannot be created for the domain root. Use an A record' },
  cname_conflict: { ru: 'Для этого имени уже есть другие записи — CNAME должен быть единственным', tg: 'Барои ин ном сабтҳои дигар ҳастанд — CNAME бояд ягона бошад', en: 'This name already has other records — a CNAME must be the only one' },
  mx_priority: { ru: 'Приоритет — число от 0 до 65535', tg: 'Афзалият — рақам аз 0 то 65535', en: 'Priority is a number from 0 to 65535' },
  txt_length: { ru: 'Не больше 2048 символов', tg: 'На зиёда аз 2048 аломат', en: 'No more than 2048 characters' },
  ttl: { ru: 'Выберите TTL: 5 минут, 1 час или 1 сутки', tg: 'TTL-ро интихоб кунед: 5 дақиқа, 1 соат ё 1 шабонарӯз', en: 'Choose a TTL: 5 minutes, 1 hour or 1 day' },
};

/** Подсказка, если не хватает данных владельца (по первому пропущенному полю). */
export const registrantMissingText: Dict<RegistrantField> = {
  tax_id: { ru: 'Заполните ИНН компании — он нужен для регистрации домена', tg: 'РМА-и ширкатро пур кунед — он барои сабти домен лозим аст', en: 'Fill in the company TIN — it is needed to register a domain' },
  legal_address: { ru: 'Заполните юридический адрес компании — он нужен для регистрации домена', tg: 'Суроғаи ҳуқуқии ширкатро пур кунед — он барои сабти домен лозим аст', en: 'Fill in the company legal address — it is needed to register a domain' },
  passport: { ru: 'Заполните паспортные данные — они нужны для регистрации домена', tg: 'Маълумоти шиносномаро пур кунед — он барои сабти домен лозим аст', en: 'Fill in your passport details — they are needed to register a domain' },
  phone: { ru: 'Подтвердите телефон — он нужен для регистрации домена', tg: 'Телефонро тасдиқ кунед — он барои сабти домен лозим аст', en: 'Confirm your phone — it is needed to register a domain' },
  full_name: { ru: 'Заполните ФИО — оно нужно для регистрации домена', tg: 'Ному насабро пур кунед — он барои сабти домен лозим аст', en: 'Fill in your full name — it is needed to register a domain' },
};
