/**
 * Услуги клиента и «Очередь выдачи» (change add-manual-provisioning, spec service-provisioning).
 * Чужая услуга — 404. Очередь и выдачу видят только инженер и администратор.
 */
import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CompleteDomainTaskBody, IdParams } from '@ayon/schema';
import { ProvisionResult } from '@ayon/types';
import { ActiveAccount, Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';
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

  @Client() @ActiveAccount() @Post(':id/credentials/reveal') @HttpCode(200)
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

  /** Задача по домену (add-domain-ordering): «Зарегистрирован», «Имя занято», «Продлён», «Готово». Повтор — 409 task_already_done. */
  @Staff('engineer', 'admin') @Post(':id/complete-domain') @HttpCode(200)
  completeDomain(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.services.completeDomain(parse(IdParams, params).id, parse(CompleteDomainTaskBody, body), a.userId);
  }

  /** Данные владельца для панели реестра — отдельным запросом, каждый показ в аудите. */
  @Staff('engineer', 'admin') @Get(':id/registrant')
  registrant(@Param() params: unknown, @Auth() a: AuthContext) {
    return this.services.registrant(parse(IdParams, params).id, a.userId);
  }
}
