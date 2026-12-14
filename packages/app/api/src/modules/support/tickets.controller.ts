/**
 * Обращения клиента (change add-support-tickets, spec support): список, создание, обращение по номеру, ответ.
 * Чужое обращение — 404 (условие по аккаунту в запросе репозитория).
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { ApprovedAccount, Auth, Client, type AuthContext } from '../auth/auth.guard';

import { SupportService } from './support.service';

@Controller()
export class TicketsController {
  constructor(private readonly support: SupportService) {}

  @Client() @Route('GET /v1/tickets')
  list(@Auth() a: AuthContext) {
    return this.support.listForClient(a.accountId);
  }

  /** Создать обращение может проверенный аккаунт (как и заказать). */
  @Client() @ApprovedAccount() @Route('POST /v1/tickets')
  create(@In() i: RouteIn<'POST /v1/tickets'>, @Auth() a: AuthContext) {
    return this.support.create(a.accountId, a.userId, i.body);
  }

  @Client() @Route('GET /v1/tickets/:number')
  get(@In() i: RouteIn<'GET /v1/tickets/:number'>, @Auth() a: AuthContext) {
    return this.support.getForClient(a.accountId, i.params.number);
  }

  @Client() @Route('POST /v1/tickets/:number/messages') @HttpCode(204)
  async reply(@In() i: RouteIn<'POST /v1/tickets/:number/messages'>, @Auth() a: AuthContext) {
    const b = i.body;
    await this.support.clientReply(a.accountId, a.userId, i.params.number, b.text, b.attachmentIds);
  }
}
