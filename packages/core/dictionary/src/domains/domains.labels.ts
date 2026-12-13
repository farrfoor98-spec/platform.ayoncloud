import type { DnsRecordType, DomainAvailability, DomainStatus, DomainTaskKind } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Домены и DNS (change add-domain-ordering). Тексты — из specs/domains.

export const domainStatusLabel: Dict<DomainStatus> = {
  registering: { ru: 'Регистрируется', tg: 'Сабт мешавад', en: 'Registering' },
  active: { ru: 'Активен', tg: 'Фаъол', en: 'Active' },
  expiring: { ru: 'Скоро истекает', tg: 'Ба зудӣ мӯҳлаташ мегузарад', en: 'Expiring soon' },
  expired: { ru: 'Истёк', tg: 'Мӯҳлаташ гузашт', en: 'Expired' },
  deleted: { ru: 'Удалён из реестра', tg: 'Аз феҳрист хориҷ шуд', en: 'Deleted from registry' },
  not_registered: { ru: 'Не зарегистрирован', tg: 'Сабт нашуд', en: 'Not registered' },
};

export const domainAvailabilityLabel: Dict<DomainAvailability> = {
  free: { ru: 'Свободен', tg: 'Озод', en: 'Available' },
  taken: { ru: 'Занят', tg: 'Банд', en: 'Taken' },
  unknown: { ru: 'Проверим вручную', tg: 'Дастӣ месанҷем', en: 'We will check manually' },
};

export const domainTaskKindLabel: Dict<DomainTaskKind> = {
  register: { ru: 'Регистрация', tg: 'Сабт', en: 'Registration' },
  renew: { ru: 'Продление', tg: 'Тамдид', en: 'Renewal' },
  nameservers: { ru: 'Серверы имён', tg: 'Серверҳои номҳо', en: 'Name servers' },
};

export const dnsRecordTypeLabel: Record<DnsRecordType, string> = { A: 'A', AAAA: 'AAAA', CNAME: 'CNAME', MX: 'MX', TXT: 'TXT' };

/** Подписи TTL по секундам. */
export const dnsTtlLabel: Dict<'300' | '3600' | '86400'> = {
  '300': { ru: '5 минут', tg: '5 дақиқа', en: '5 minutes' },
  '3600': { ru: '1 час', tg: '1 соат', en: '1 hour' },
  '86400': { ru: '1 сутки', tg: '1 шабонарӯз', en: '1 day' },
};
