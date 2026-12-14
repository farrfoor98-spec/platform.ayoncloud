/**
 * Услуги клиента и «Очередь выдачи» (change add-manual-provisioning, spec service-provisioning).
 * Чужая услуга — 404. Очередь и выдачу видят только инженер и администратор.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { ActiveAccount, Auth, Client, Staff, type AuthContext } from '../auth/auth.guard';

import { ServicesService } from './services.service';

@Controller()
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Client() @Route('GET /v1/services')
  list(@Auth() a: AuthContext) {
    return this.services.list(a.accountId);
  }

  @Client() @Route('GET /v1/services/:id')
  get(@In() i: RouteIn<'GET /v1/services/:id'>, @Auth() a: AuthContext) {
    return this.services.get(a.accountId, i.params.id);
  }

  @Client() @ActiveAccount() @Route('POST /v1/services/:id/credentials/reveal') @HttpCode(200)
  reveal(@In() i: RouteIn<'POST /v1/services/:id/credentials/reveal'>, @Auth() a: AuthContext) {
    return this.services.reveal(a.accountId, a.userId, i.params.id);
  }
}

@Controller()
export class AdminProvisioningController {
  constructor(private readonly services: ServicesService) {}

  @Staff('engineer', 'admin') @Route('GET /v1/admin/provisioning-tasks')
  queue() {
    return this.services.queue();
  }

  @Staff('engineer', 'admin') @Route('POST /v1/admin/provisioning-tasks/:id/complete') @HttpCode(200)
  complete(@In() i: RouteIn<'POST /v1/admin/provisioning-tasks/:id/complete'>, @Auth() a: AuthContext) {
    return this.services.complete(i.params.id, i.body, a.userId);
  }

  /** Задача по домену (add-domain-ordering): «Зарегистрирован», «Имя занято», «Продлён», «Готово». Повтор — 409 task_already_done. */
  @Staff('engineer', 'admin') @Route('POST /v1/admin/provisioning-tasks/:id/complete-domain') @HttpCode(200)
  completeDomain(@In() i: RouteIn<'POST /v1/admin/provisioning-tasks/:id/complete-domain'>, @Auth() a: AuthContext) {
    return this.services.completeDomain(i.params.id, i.body, a.userId);
  }

  /** Данные владельца для панели реестра — отдельным запросом, каждый показ в аудите. */
  @Staff('engineer', 'admin') @Route('GET /v1/admin/provisioning-tasks/:id/registrant')
  registrant(@In() i: RouteIn<'GET /v1/admin/provisioning-tasks/:id/registrant'>, @Auth() a: AuthContext) {
    return this.services.registrant(i.params.id, a.userId);
  }
}
