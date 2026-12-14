/**
 * Домены клиента и удаление из реестра сотрудником (change add-domain-ordering, spec domains).
 * Заказ — POST /v1/orders/domains в OrdersController; DNS-записи — DnsController.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';

import { DomainsService } from './domains.service';

@Controller()
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  /** Лимит — на аккаунт; без аккаунта (ещё не создан) — на пользователя. */
  @Client() @Route('GET /v1/domains/search')
  search(@In() i: RouteIn<'GET /v1/domains/search'>, @Auth() a: AuthContext) {
    return this.domains.search(a.accountId ?? `user:${a.userId}`, i.query.q);
  }

  @Client() @Route('GET /v1/domains')
  list(@Auth() a: AuthContext) {
    return this.domains.list(a.accountId);
  }

  @Client() @Route('GET /v1/domains/:id')
  get(@In() i: RouteIn<'GET /v1/domains/:id'>, @Auth() a: AuthContext) {
    return this.domains.get(a.accountId, i.params.id);
  }

  @Client() @Route('PATCH /v1/domains/:id')
  patch(@In() i: RouteIn<'PATCH /v1/domains/:id'>, @Auth() a: AuthContext) {
    return this.domains.setAutoRenew(a.accountId, i.params.id, i.body.autoRenew, a.userId);
  }

  /** Счёт на продление (или уже открытый); хватает баланса — сразу оплачен. */
  @Client() @Route('POST /v1/domains/:id/renew') @HttpCode(200)
  renew(@In() i: RouteIn<'POST /v1/domains/:id/renew'>, @Auth() a: AuthContext) {
    return this.domains.renew(a.accountId, i.params.id);
  }

  @Client() @Route('PUT /v1/domains/:id/nameservers')
  nameservers(@In() i: RouteIn<'PUT /v1/domains/:id/nameservers'>, @Auth() a: AuthContext) {
    const b = i.body;
    return this.domains.setNameservers(a.accountId, i.params.id, b.mode === 'ayon' ? null : b.hosts, a.userId);
  }
}

@Controller()
export class AdminDomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Staff('engineer', 'admin') @Route('GET /v1/admin/domains/expired')
  expired() {
    return this.domains.listExpired();
  }

  /** Истёкший домен удалён из реестра: имя освобождается, зона снимается с DNS. Только администратор (design, таблица API). */
  @Staff('admin') @Route('POST /v1/admin/domains/:id/delete') @HttpCode(204)
  remove(@In() i: RouteIn<'POST /v1/admin/domains/:id/delete'>, @Auth() a: AuthContext) {
    return this.domains.markDeleted(i.params.id, a.userId);
  }
}
