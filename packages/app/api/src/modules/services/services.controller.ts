/**
 * Услуги клиента и «Очередь выдачи» (change add-manual-provisioning, spec service-provisioning).
 * Чужая услуга — 404. Очередь и выдачу видят только инженер и администратор.
 */
import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { IdParams } from '@ayon/schema';
import { ProvisionResult } from '@ayon/types';
import { Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';
import { ServicesService } from './services.service';

@Controller('v1/services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Client() @Get()
  list(@Auth() a: AuthContext) {
    return this.services.list(a.accountId);
  }

  @Client() @Get(':id')
  get(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.services.get(a.accountId, parse(IdParams, params).id);
  }

  @Client() @Post(':id/credentials/reveal') @HttpCode(200)
  reveal(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.services.reveal(a.accountId, a.userId, parse(IdParams, params).id);
  }
}

@Controller('v1/admin/provisioning-tasks')
export class AdminProvisioningController {
  constructor(private readonly services: ServicesService) {}

  @Staff('engineer', 'admin') @Get()
  queue() {
    return this.services.queue();
  }

  @Staff('engineer', 'admin') @Post(':id/complete') @HttpCode(200)
  complete(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.services.complete(parse(IdParams, params).id, parse(ProvisionResult, body), a.userId);
  }
}
