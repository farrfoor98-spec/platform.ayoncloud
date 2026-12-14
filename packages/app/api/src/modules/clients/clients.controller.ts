/**
 * «Клиенты» в админке (change add-admin-clients, spec admin-clients): поиск аккаунтов, карточка, журнал,
 * показ полного телефона и реквизитов (с аудитом), ограничение аккаунта. Доступ — design.md → API.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ClientRevealBody, ClientSearchQuery, IdParams, RestrictAccountBody } from '@ayon/schema';
import { STAFF_ROLES } from '@ayon/domain';
import { ClientsRepository } from '@ayon/repository';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';

@Controller('v1/admin/accounts')
export class ClientsController {
  constructor(private readonly clients: ClientsRepository) {}

  @Staff(...STAFF_ROLES) @Get()
  search(@Query() query: unknown) {
    return this.clients.search(parse(ClientSearchQuery, query).q);
  }

  @Staff(...STAFF_ROLES) @Get(':id')
  card(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.clients.card(parse(IdParams, params).id, { id: a.userId, role: a.role });
  }

  @Staff(...STAFF_ROLES) @Get(':id/audit')
  audit(@Param() params: unknown) {
    return this.clients.audit(parse(IdParams, params).id);
  }

  /** Бухгалтер и администратор; инженер и модератор получают 403 из репозитория (без записи в журнал). */
  @Staff(...STAFF_ROLES) @Post(':id/reveal') @HttpCode(200)
  async reveal(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const id = parse(IdParams, params).id;
    const b = parse(ClientRevealBody, body);
    const actor = { id: a.userId, role: a.role };
    return b.field === 'phone' ? this.clients.revealPhone(id, b.userId, actor) : { bank: await this.clients.revealBank(id, actor) };
  }

  @Staff('admin') @Post(':id/block') @HttpCode(204)
  async block(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    await this.clients.restrict(parse(IdParams, params).id, parse(RestrictAccountBody, body).reason, a.userId);
  }

  @Staff('admin') @Post(':id/unblock') @HttpCode(204)
  async unblock(@Param() params: unknown, @Auth() a: AuthContext) {
    await this.clients.unrestrict(parse(IdParams, params).id, a.userId);
  }
}
