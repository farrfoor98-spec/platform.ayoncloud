/**
 * «Клиенты» в админке (change add-admin-clients, spec admin-clients): поиск аккаунтов, карточка, журнал,
 * показ полного телефона и реквизитов (с аудитом), ограничение аккаунта. Доступ — design.md → API.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { STAFF_ROLES } from '@ayon/domain';
import { ClientsRepository } from '@ayon/repository';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';

@Controller()
export class ClientsController {
  constructor(private readonly clients: ClientsRepository) {}

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/accounts')
  search(@In() i: RouteIn<'GET /v1/admin/accounts'>) {
    return this.clients.search(i.query.q);
  }

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/accounts/:id')
  card(@In() i: RouteIn<'GET /v1/admin/accounts/:id'>, @Auth() a: AuthContext) {
    return this.clients.card(i.params.id, { id: a.userId, role: a.role });
  }

  @Staff(...STAFF_ROLES) @Route('GET /v1/admin/accounts/:id/audit')
  audit(@In() i: RouteIn<'GET /v1/admin/accounts/:id/audit'>) {
    return this.clients.audit(i.params.id);
  }

  /** Бухгалтер и администратор; инженер и модератор получают 403 из репозитория (без записи в журнал). */
  @Staff(...STAFF_ROLES) @Route('POST /v1/admin/accounts/:id/reveal') @HttpCode(200)
  async reveal(@In() i: RouteIn<'POST /v1/admin/accounts/:id/reveal'>, @Auth() a: AuthContext) {
    const id = i.params.id;
    const b = i.body;
    const actor = { id: a.userId, role: a.role };
    return b.field === 'phone' ? this.clients.revealPhone(id, b.userId, actor) : { bank: await this.clients.revealBank(id, actor) };
  }

  @Staff('admin') @Route('POST /v1/admin/accounts/:id/block') @HttpCode(204)
  async block(@In() i: RouteIn<'POST /v1/admin/accounts/:id/block'>, @Auth() a: AuthContext) {
    await this.clients.restrict(i.params.id, i.body.reason, a.userId);
  }

  @Staff('admin') @Route('POST /v1/admin/accounts/:id/unblock') @HttpCode(204)
  async unblock(@In() i: RouteIn<'POST /v1/admin/accounts/:id/unblock'>, @Auth() a: AuthContext) {
    await this.clients.unrestrict(i.params.id, a.userId);
  }
}
