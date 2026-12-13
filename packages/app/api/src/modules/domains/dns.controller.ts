/**
 * DNS-записи домена (change add-domain-ordering, spec domains → DNS records). Правила — validateRecord в @ayon/domain;
 * при своих NS — dns_external_ns, пока домен регистрируется — dns_not_ready. Каждое изменение публикуется через outbox.
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { DnsRecordBody, DomainRecordParams, IdParams } from '@ayon/schema';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { DomainsService } from './domains.service';

@Controller('v1/domains/:id/records')
export class DnsController {
  constructor(private readonly domains: DomainsService) {}

  @Client() @Get()
  list(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.domains.listRecords(a.accountId, parse(IdParams, params).id);
  }

  @Client() @Post()
  add(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.domains.addRecord(a.accountId, parse(IdParams, params).id, parse(DnsRecordBody, body), a.userId);
  }

  @Client() @Patch(':recordId')
  update(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const p = parse(DomainRecordParams, params);
    return this.domains.updateRecord(a.accountId, p.id, p.recordId, parse(DnsRecordBody, body), a.userId);
  }

  @Client() @Delete(':recordId') @HttpCode(204)
  remove(@Param() params: unknown, @Auth() a: AuthContext) {
    const p = parse(DomainRecordParams, params);
    return this.domains.removeRecord(a.accountId, p.id, p.recordId, a.userId);
  }
}
