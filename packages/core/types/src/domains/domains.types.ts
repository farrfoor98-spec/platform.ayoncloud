import { z } from 'zod';

/** Зоны, в которых AYON регистрирует домены (change add-domain-ordering). Продаётся та, что есть в каталоге. */
export const DomainZone = z.enum(['.tj', '.com.tj']);
export type DomainZone = z.infer<typeof DomainZone>;

/** Результат поиска по одной зоне: unknown — реестр не ответил за 5 с («Проверим вручную»). */
export const DomainAvailability = z.enum(['free', 'taken', 'unknown']);
export type DomainAvailability = z.infer<typeof DomainAvailability>;

/** Статус домена для клиента. Не хранится: считается из статуса услуги и даты окончания (domainStatus в @ayon/domain). */
export const DomainStatus = z.enum(['registering', 'active', 'expiring', 'expired', 'deleted', 'not_registered']);
export type DomainStatus = z.infer<typeof DomainStatus>;

export const DnsRecordType = z.enum(['A', 'AAAA', 'CNAME', 'MX', 'TXT']);
export type DnsRecordType = z.infer<typeof DnsRecordType>;

/** TTL в секундах: «5 минут», «1 час», «1 сутки». */
export const DNS_TTLS = [300, 3600, 86400] as const;
export type DnsTtl = (typeof DNS_TTLS)[number];

/** Почему запись отклонена: details.reason у ошибки dns_record_invalid. Текст — dnsRecordReasonText в @ayon/dictionary. */
export const DnsRecordInvalidReason = z.enum(['name', 'value', 'ipv4', 'ipv6', 'hostname', 'cname_root', 'cname_conflict', 'mx_priority', 'txt_length', 'ttl']);
export type DnsRecordInvalidReason = z.infer<typeof DnsRecordInvalidReason>;

/** Какого поля владельца не хватает для регистрации: details.missing у ошибки registrant_incomplete. */
export const RegistrantField = z.enum(['tax_id', 'legal_address', 'passport', 'phone', 'full_name']);
export type RegistrantField = z.infer<typeof RegistrantField>;

/** Задача по домену в «Очереди выдачи»: регистрация, продление, смена серверов имён. */
export const DomainTaskKind = z.enum(['register', 'renew', 'nameservers']);
export type DomainTaskKind = z.infer<typeof DomainTaskKind>;

/** Чем сотрудник закрывает задачу по домену. */
export const DomainTaskOutcome = z.enum(['registered', 'renewed', 'ns_set', 'taken']);
export type DomainTaskOutcome = z.infer<typeof DomainTaskOutcome>;

/** Серверы имён AYON (собственный PowerDNS). */
export const AYON_NAMESERVERS = ['ns1.ayon.tj', 'ns2.ayon.tj'] as const;
