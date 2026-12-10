/**
 * Каталог (change add-catalog-admin, spec catalog): публичный каталог без входа,
 * чтение в админке для всех сотрудников, изменения — только администратор. Данные и аудит — CatalogRepository.
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { AddonBody, DiscountsBody, OsBody, OsIdParams, PatchOsBody, PlanBody, PlanIdParams, PlanOsBody } from '@ayon/schema';
import { CatalogRepository } from '@ayon/repository';
import { Auth, Public, Staff, type AuthContext } from '../auth/auth.guard';
import { parse } from '../auth/http';

/** Читать каталог в админке может любой сотрудник. */
const ALL_STAFF = ['engineer', 'accountant', 'moderator', 'admin'] as const;

@Controller('v1/catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogRepository) {}

  /** Без снятых тарифов и выключенных образов. Кэш — revalidate 60 с в кабинете, без Cache-Control. */
  @Public() @Get()
  get() {
    return this.catalog.publicCatalog();
  }
}

@Controller('v1/admin/catalog')
export class AdminCatalogController {
  constructor(private readonly catalog: CatalogRepository) {}

  @Staff(...ALL_STAFF) @Get('plans')
  plans() {
    return this.catalog.listPlans();
  }

  @Staff('admin') @Post('plans')
  createPlan(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.catalog.createPlan(parse(PlanBody, body), a.userId);
  }

  @Staff('admin') @Patch('plans/:id')
  updatePlan(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { id } = parse(PlanIdParams, params);
    return this.catalog.updatePlan(id, parse(PlanBody, body), a.userId);
  }

  @Staff('admin') @Delete('plans/:id') @HttpCode(204)
  async deletePlan(@Param() params: unknown, @Auth() a: AuthContext) {
    const { id } = parse(PlanIdParams, params);
    await this.catalog.deletePlan(id, a.userId);
  }

  @Staff('admin') @Put('plans/:id/os')
  setPlanOs(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { id } = parse(PlanIdParams, params);
    return this.catalog.setPlanOs(id, parse(PlanOsBody, body).osIds, a.userId);
  }

  @Staff(...ALL_STAFF) @Get('os')
  os() {
    return this.catalog.listOs();
  }

  @Staff('admin') @Post('os')
  createOs(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.catalog.createOs(parse(OsBody, body), a.userId);
  }

  @Staff('admin') @Patch('os/:id')
  updateOs(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { id } = parse(OsIdParams, params);
    return this.catalog.updateOs(id, parse(PatchOsBody, body), a.userId);
  }

  @Staff(...ALL_STAFF) @Get('addons')
  addons() {
    return this.catalog.listAddons();
  }

  @Staff('admin') @Post('addons')
  createAddon(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.catalog.createAddon(parse(AddonBody, body), a.userId);
  }

  @Staff('admin') @Patch('addons/:id')
  updateAddon(@Param() params: unknown, @Body() body: unknown, @Auth() a: AuthContext) {
    const { id } = parse(PlanIdParams, params);
    return this.catalog.updateAddon(id, parse(AddonBody, body), a.userId);
  }

  @Staff(...ALL_STAFF) @Get('discounts')
  discounts() {
    return this.catalog.listDiscounts();
  }

  @Staff('admin') @Put('discounts')
  setDiscounts(@Body() body: unknown, @Auth() a: AuthContext) {
    return this.catalog.setDiscounts(parse(DiscountsBody, body).discounts, a.userId);
  }
}
