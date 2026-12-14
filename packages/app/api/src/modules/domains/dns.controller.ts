/**
 * DNS-записи домена (change add-domain-ordering, spec domains → DNS records). Правила — validateRecord в @ayon/domain;
 * при своих NS — dns_external_ns, пока домен регистрируется — dns_not_ready. Каждое изменение публикуется через outbox.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Client, type AuthContext } from '../auth/auth.guard';

import { DomainsService } from './domains.service';

@Controller()
export class DnsController {
  constructor(private readonly domains: DomainsService) {}

  @Client() @Route('GET /v1/domains/:id/records')
  list(@In() i: RouteIn<'GET /v1/domains/:id/records'>, @Auth() a: AuthContext) {
    return this.domains.listRecords(a.accountId, i.params.id);
  }

  @Client() @Route('POST /v1/domains/:id/records')
  add(@In() i: RouteIn<'POST /v1/domains/:id/records'>, @Auth() a: AuthContext) {
    return this.domains.addRecord(a.accountId, i.params.id, i.body, a.userId);
  }

  @Client() @Route('PATCH /v1/domains/:id/records/:recordId')
  update(@In() i: RouteIn<'PATCH /v1/domains/:id/records/:recordId'>, @Auth() a: AuthContext) {
    const p = i.params;
    return this.domains.updateRecord(a.accountId, p.id, p.recordId, i.body, a.userId);
  }

  @Client() @Route('DELETE /v1/domains/:id/records/:recordId') @HttpCode(204)
  remove(@In() i: RouteIn<'DELETE /v1/domains/:id/records/:recordId'>, @Auth() a: AuthContext) {
    const p = i.params;
    return this.domains.removeRecord(a.accountId, p.id, p.recordId, a.userId);
  }
}
