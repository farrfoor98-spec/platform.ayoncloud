/**
 * Очередь обращений для инженеров и администраторов (change add-support-tickets, spec support → Staff queue, Assignment).
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { StaffTicketMessageBody, StaffTicketPatchBody, TicketNumberParams, TicketQueueQuery } from '@ayon/schema';
import { Auth, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { SupportService } from './support.service';

@Controller('v1/admin/tickets')
export class AdminTicketsController {
  constructor(private readonly support: SupportService) {}

  @Staff('engineer', 'admin') @Get()
  queue(@Query() query: unknown) {
    return this.support.queue(parse(TicketQueueQuery, query).status ?? 'open');
  }

  @Staff('engineer', 'admin') @Get('assignees')
  assignees() {
    return this.support.assignees();
  }

  @Staff('engineer', 'admin') @Get(':number')
  get(@Param() params: unknown) {
    return this.support.getForStaff(parse(TicketNumberParams, params).number);
  }

  /** Ответ клиенту (internal = false) или заметка для своих (internal = true). */
  @Staff('engineer', 'admin') @Post(':number/messages') @HttpCode(204)
  async message(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const b = parse(StaffTicketMessageBody, body);
    await this.support.staffMessage(parse(TicketNumberParams, params).number, a.userId, b.text, b.internal, b.attachmentIds);
  }

  @Staff('engineer', 'admin') @Patch(':number') @HttpCode(204)
  async patch(@Param() params: unknown, @Body() body: unknown) {
    await this.support.staffUpdate(parse(TicketNumberParams, params).number, parse(StaffTicketPatchBody, body));
  }
}
