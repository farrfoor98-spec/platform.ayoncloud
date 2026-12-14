/**
 * Очередь обращений для инженеров и администраторов (change add-support-tickets, spec support → Staff queue, Assignment).
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';

import { SupportService } from './support.service';

@Controller()
export class AdminTicketsController {
  constructor(private readonly support: SupportService) {}

  @Staff('engineer', 'admin') @Route('GET /v1/admin/tickets')
  queue(@In() i: RouteIn<'GET /v1/admin/tickets'>) {
    return this.support.queue(i.query.status ?? 'open');
  }

  @Staff('engineer', 'admin') @Route('GET /v1/admin/tickets/assignees')
  assignees() {
    return this.support.assignees();
  }

  @Staff('engineer', 'admin') @Route('GET /v1/admin/tickets/:number')
  get(@In() i: RouteIn<'GET /v1/admin/tickets/:number'>) {
    return this.support.getForStaff(i.params.number);
  }

  /** Ответ клиенту (internal = false) или заметка для своих (internal = true). */
  @Staff('engineer', 'admin') @Route('POST /v1/admin/tickets/:number/messages') @HttpCode(204)
  async message(@In() i: RouteIn<'POST /v1/admin/tickets/:number/messages'>, @Auth() a: AuthContext) {
    const b = i.body;
    await this.support.staffMessage(i.params.number, a.userId, b.text, b.internal, b.attachmentIds);
  }

  @Staff('engineer', 'admin') @Route('PATCH /v1/admin/tickets/:number') @HttpCode(204)
  async patch(@In() i: RouteIn<'PATCH /v1/admin/tickets/:number'>) {
    await this.support.staffUpdate(i.params.number, i.body);
  }
}
