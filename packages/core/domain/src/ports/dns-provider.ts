import type { DnsRecordType } from '@ayon/types';

/** Зона целиком: синхронизация идемпотентна — повтор того же вызова даёт то же состояние (design, решение 5). */
export interface DnsZone {
  fqdn: string;
  nameservers: string[];
  records: { type: DnsRecordType; name: string; value: string; ttl: number; priority: number | null }[];
}

/** Порт DNS-хостинга. Реализации: dns-powerdns (свой PowerDNS), dns-dev (пишет в лог). */
export interface DnsProvider {
  readonly id: string;
  syncZone(zone: DnsZone): Promise<void>;
  deleteZone(fqdn: string): Promise<void>;
}
