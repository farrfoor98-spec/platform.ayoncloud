import type { DomainStatus, DomainTaskKind, DomainTaskOutcome, DomainZone, DnsRecordType, RegistrantField } from '@ayon/types';
import type { RegistrantContact } from '@ayon/domain';

/** Домен в «Моих доменах» и карточке (change add-domain-ordering). Данных владельца здесь нет. */
export interface DomainItem {
  id: string;
  serviceId: string;
  fqdn: string;
  status: DomainStatus;
  expiresAt: Date | null;
  nameservers: string[];
  usesAyonDns: boolean;
  autoRenew: boolean;
  /** Цена продления за год, дирамы — зафиксирована при покупке. */
  renewPrice: number | null;
  /** Открытый счёт на продление текущего срока, если есть. */
  openRenewalInvoiceId: string | null;
  createdAt: Date;
}

/** Зона в продаже: тариф каталога, цены за год в дирамах, кто выдаёт (plans.provisioner → регистратор). */
export interface DomainZoneOffer { planId: string; zone: DomainZone; price: number; renewPrice: number; provisioner: string }

export interface DnsRecordItem { id: string; type: DnsRecordType; name: string; value: string; ttl: number; priority: number | null }

export interface DnsRecordWrite { type: DnsRecordType; name: string; value: string; ttl: number; priority?: number | null }

/** Данные владельца для оформления: зашифрованный контакт (кладётся в позицию заказа) или чего не хватает. */
export type SealedRegistrant = { ok: true; sealed: string } | { ok: false; missing: RegistrantField[] };

/** Зона для синхронизации DNS (диспетчер выдачи). remove — зону надо удалить: свои NS, домен удалён или не зарегистрирован. */
export interface ZoneState {
  fqdn: string;
  nameservers: string[];
  remove: boolean;
  records: { type: DnsRecordType; name: string; value: string; ttl: number; priority: number | null }[];
}

export interface CompleteDomainTaskInput { taskId: string; outcome: DomainTaskOutcome; expiresAt?: Date; actorId: string | null }

/** Задача по домену для «Очереди выдачи». */
export interface DomainTaskInfo {
  kind: DomainTaskKind;
  domainId: string;
  fqdn: string;
  expiresAt: Date | null;
  nameservers: string[];
  /** Номер счёта продления (для задачи продления). */
  invoiceNumber: number | null;
  /** Сумма, дирамы: регистрация — цена позиции (её вернёт «Имя занято»), продление — счёт. */
  price: number | null;
}

export interface ExpiredDomain { id: string; fqdn: string; accountName: string; expiresAt: Date }

export interface RenewalRun { reminders: number; autoRenewed: number; invoices: number }

export type { RegistrantContact };
