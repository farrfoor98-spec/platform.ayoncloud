/**
 * Регионы и дата-центры (change add-regions, spec regions): список для клиентов без входа,
 * список и правка для администратора. Данные, аудит и событие — RegionsRepository.
 */
import { Controller } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { RegionsRepository } from '@ayon/repository';
import { Auth, Public, Staff, type AuthContext } from '../auth/auth.guard';

@Controller()
export class RegionsController {
  constructor(private readonly regions: RegionsRepository) {}

  /** Без «скрыт», порядок live → build → plan. Нужен карте на входе и регистрации — без сессии. */
  @Public() @Route('GET /v1/regions')
  list() {
    return this.regions.listForClients();
  }
}

@Controller()
export class AdminRegionsController {
  constructor(private readonly regions: RegionsRepository) {}

  @Staff('admin') @Route('GET /v1/admin/regions')
  list() {
    return this.regions.listAll();
  }

  @Staff('admin') @Route('PATCH /v1/admin/regions/:id')
  update(@In() i: RouteIn<'PATCH /v1/admin/regions/:id'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    return this.regions.update(id, i.body, a.userId);
  }
}
