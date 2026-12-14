/**
 * Обращения клиента (change add-support-tickets, spec support): список, создание, обращение по номеру, ответ.
 * Чужое обращение — 404 (условие по аккаунту в запросе репозитория).
 */
import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CreateTicketBody, TicketMessageBody, TicketNumberParams } from '@ayon/schema';
import { ApprovedAccount, Auth, Client, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { SupportService } from './support.service';

@Controller('v1/tickets')
export class TicketsController {
  constructor(private readonly support: SupportService) {}

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.support.listForClient(a.accountId);
  }

  /** Создать обращение может проверенный аккаунт (как и заказать). */
  @Client() @ApprovedAccount() @Post()
  create(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.support.create(a.accountId, a.userId, parse(CreateTicketBody, body));
  }

  @Client() @Get(':number')
  get(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.support.getForClient(a.accountId, parse(TicketNumberParams, params).number);
  }

  @Client() @Post(':number/messages') @HttpCode(204)
  async reply(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const b = parse(TicketMessageBody, body);
    await this.support.clientReply(a.accountId, a.userId, parse(TicketNumberParams, params).number, b.text, b.attachmentIds);
  }
}
