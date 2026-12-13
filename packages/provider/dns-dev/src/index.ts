/**
 * DNS для разработки (change add-domain-ordering, решение 5): зону не публикует, а пишет в лог её размер.
 * В production не работает — так прод не запустится без настоящего DNS (DNS_PROVIDER=powerdns).
 */
import type { DnsProvider, DnsZone } from '@ayon/domain';
import { createLogger } from '@ayon/lib-logger';

export class DevDnsProvider implements DnsProvider {
  readonly id = 'dev';
  private readonly log = createLogger('dns-dev');

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async syncZone(zone: DnsZone): Promise<void> {
    this.guard();
    this.log.info(`[dns-dev] sync ${zone.fqdn}: ${zone.records.length} records, NS ${zone.nameservers.join(', ')}`);
  }

  async deleteZone(fqdn: string): Promise<void> {
    this.guard();
    this.log.info(`[dns-dev] delete ${fqdn}`);
  }

  private guard() {
    if (this.env.NODE_ENV === 'production') throw new Error('dns-dev cannot be used in production: set DNS_PROVIDER=powerdns');
  }
}
