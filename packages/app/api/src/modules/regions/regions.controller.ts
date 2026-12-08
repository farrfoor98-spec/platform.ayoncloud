/**
 * Регионы и дата-центры (change add-regions, spec regions): список для клиентов без входа,
 * список и правка для администратора. Данные, аудит и событие — RegionsRepository.
 */
import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { PatchRegionBody, RegionIdParams } from '@ayon/schema';
import { RegionsRepository } from '@ayon/repository';
import { Auth, Public, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';

@Controller('v1/regions')
export class RegionsController {
  constructor(private readonly regions: RegionsRepository) {}

  /** Без «скрыт», порядок live → build → plan. Нужен карте на входе и регистрации — без сессии. */
  @Public() @Get()
  list() {
    return this.regions.listForClients();
  }
}

@Controller('v1/admin/regions')
export class AdminRegionsController {
  constructor(private readonly regions: RegionsRepository) {}

  @Staff('admin') @Get()
  list() {
    return this.regions.listAll();
  }

  @Staff('admin') @Patch(':id')
  update(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { id } = parse(RegionIdParams, params);
    return this.regions.update(id, parse(PatchRegionBody, body), a.userId);
  }
}
