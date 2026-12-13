/**
 * Публикация зоны домена (change add-domain-ordering, решение 5): событие dns-changed → текущее состояние домена → DNS-провайдер.
 * Всегда вся зона целиком, поэтому повтор после сбоя и два события подряд безопасны. Ошибка провайдера → outbox повторит.
 */
import type { DnsProvider } from '@ayon/domain';
import type { ZoneState } from '@ayon/repository';

export interface ZoneSource { zoneState(domainId: string): Promise<ZoneState | null> }

export async function syncDomainZone(domains: ZoneSource, dns: DnsProvider, domainId: string): Promise<'synced' | 'deleted' | 'missing'> {
  const z = await domains.zoneState(domainId);
  if (!z) return 'missing';
  // Свои NS, домен ещё не зарегистрирован или удалён из реестра — зоны у нас быть не должно.
  if (z.remove) {
    await dns.deleteZone(z.fqdn);
    return 'deleted';
  }
  await dns.syncZone({ fqdn: z.fqdn, nameservers: z.nameservers, records: z.records });
  return 'synced';
}
