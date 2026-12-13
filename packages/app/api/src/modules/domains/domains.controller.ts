/**
 * Домены клиента и удаление из реестра сотрудником (change add-domain-ordering, spec domains).
 * Заказ — POST /v1/orders/domains в OrdersController; DNS-записи — DnsController.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { DomainPatchBody, DomainSearchQuery, IdParams, NameserversBody } from '@ayon/schema';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { DomainsService } from './domains.service';

@Controller('v1/domains')
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  /** Лимит — на аккаунт; без аккаунта (ещё не создан) — на пользователя. */
  @Client() @Get('search')
  search(@Query() query: unknown, @Auth() a: AuthContext) {
    return this.domains.search(a.accountId ?? `user:${a.userId}`, parse(DomainSearchQuery, query).q);
  }

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.domains.list(a.accountId);
  }

  @Client() @Get(':id')
  get(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.domains.get(a.accountId, parse(IdParams, params).id);
  }

  @Client() @Patch(':id')
  patch(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.domains.setAutoRenew(a.accountId, parse(IdParams, params).id, parse(DomainPatchBody, body).autoRenew, a.userId);
  }

  /** Счёт на продление (или уже открытый); хватает баланса — сразу оплачен. */
  @Client() @Post(':id/renew') @HttpCode(200)
  renew(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.domains.renew(a.accountId, parse(IdParams, params).id);
  }

  @Client() @Put(':id/nameservers')
  nameservers(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const b = parse(NameserversBody, body);
    return this.domains.setNameservers(a.accountId, parse(IdParams, params).id, b.mode === 'ayon' ? null : b.hosts, a.userId);
  }
}

@Controller('v1/admin/domains')
export class AdminDomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Staff('engineer', 'admin') @Get('expired')
  expired() {
    return this.domains.listExpired();
  }

  /** Истёкший домен удалён из реестра: имя освобождается, зона снимается с DNS. Только администратор (design, таблица API). */
  @Staff('admin') @Post(':id/delete') @HttpCode(204)
  remove(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.domains.markDeleted(parse(IdParams, params).id, a.userId);
  }
}
