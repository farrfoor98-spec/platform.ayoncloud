import { z } from 'zod';
import { DnsRecordType, DomainAvailability, DomainStatus, DomainTaskOutcome, DomainZone } from '@ayon/types';

/** Домены и DNS (change add-domain-ordering, spec domains). Суммы — целые дирамы. Данных владельца нет нигде, кроме ответа сотруднику. */

export const DomainSearchQuery = z.object({ q: z.string().max(300) });

/** Строка поиска по зоне: цена — регистрация за год (дирамы), только у свободных и «Проверим вручную». */
export const DomainSearchResultDto = z.object({
  fqdn: z.string(), zone: DomainZone, availability: DomainAvailability, price: z.number().int().nullable(), planId: z.string().uuid(),
});
export const DomainSearchDto = z.object({ label: z.string(), results: z.array(DomainSearchResultDto) });
export type DomainSearchDto = z.infer<typeof DomainSearchDto>;

/**
 * Оформление регистрации на 1 год. expectedTotal — итог, который видел клиент (дирамы): как у серверов —
 * выше серверного → заказ по серверному, ниже → 409 price_changed. Цены из запроса не принимаются.
 */
export const CreateDomainOrderBody = z.object({
  names: z.array(z.string().max(300)).min(1).max(10),
  expectedTotal: z.number().int().nonnegative(),
  acceptTerms: z.boolean().refine((v) => v, 'terms_required').transform(() => true as const),
});

export const DomainDto = z.object({
  id: z.string().uuid(), fqdn: z.string(), status: DomainStatus, expiresAt: z.string().datetime().nullable(),
  nameservers: z.array(z.string()), usesAyonDns: z.boolean(), autoRenew: z.boolean(),
  renewPrice: z.number().int().nullable(), openRenewalInvoiceId: z.string().uuid().nullable(), createdAt: z.string().datetime(),
});
export type DomainDto = z.infer<typeof DomainDto>;

export const DomainPatchBody = z.object({ autoRenew: z.boolean() });

/** Продление: счёт (новый или уже открытый); paidFromBalance — сразу оплачен с баланса. */
export const DomainRenewDto = z.object({ invoiceId: z.string().uuid(), paidFromBalance: z.boolean() });

export const NameserversBody = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('ayon') }),
  z.object({ mode: z.literal('custom'), hosts: z.array(z.string().max(253)).max(10) }),
]);
export const NameserversDto = z.object({ nameservers: z.array(z.string()), usesAyonDns: z.boolean() });

export const DnsRecordDto = z.object({
  id: z.string().uuid(), type: DnsRecordType, name: z.string(), value: z.string(), ttl: z.number().int(), priority: z.number().int().nullable(),
});
export type DnsRecordDto = z.infer<typeof DnsRecordDto>;

/** Тело записи. Правила (IP, CNAME, приоритет MX, длина TXT) проверяет сервер: dns_record_invalid с details.reason. */
export const DnsRecordBody = z.object({
  type: DnsRecordType,
  name: z.string().max(253),
  value: z.string().max(4096),
  ttl: z.number().int(),
  priority: z.number().int().nullable().optional(),
});

/** Истёкший домен в админке: «Удалён из реестра» доступно администратору. */
export const ExpiredDomainDto = z.object({ id: z.string().uuid(), fqdn: z.string(), accountName: z.string(), expiresAt: z.string().datetime() });

export const DomainRecordParams = z.object({ id: z.string().uuid(), recordId: z.string().uuid() });

// ---- админка

/** Закрытие задачи по домену: дата окончания — для «Зарегистрирован» и «Продлён» (ISO). */
export const CompleteDomainTaskBody = z.object({ outcome: DomainTaskOutcome, expiresAt: z.string().datetime().optional() });
export const CompleteDomainTaskDto = z.object({ domainId: z.string().uuid(), status: DomainStatus });

const PassportDto = z.object({ passportNumber: z.string(), issuedBy: z.string().optional(), issuedAt: z.string(), birthDate: z.string() });
/** Данные владельца для панели реестра — только сотруднику, каждый показ в аудите. */
export const RegistrantDto = z.object({
  fqdn: z.string(),
  contact: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('person'), fullName: z.string(), phone: z.string(), passport: PassportDto }),
    z.object({ kind: z.literal('company'), name: z.string(), taxId: z.string(), legalAddress: z.string(), contactName: z.string().nullable(), phone: z.string().nullable() }),
  ]),
});
