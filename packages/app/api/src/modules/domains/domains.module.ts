import { Module } from '@nestjs/common';
import { AdminDomainsController, DomainsController } from './domains.controller';
import { DnsController } from './dns.controller';
import { DomainsService } from './domains.service';

/** Домены и DNS (change add-domain-ordering). Проверка доступа — глобальный AuthGuard из AuthModule. */
@Module({ controllers: [DomainsController, DnsController, AdminDomainsController], providers: [DomainsService], exports: [DomainsService] })
export class DomainsModule {}
