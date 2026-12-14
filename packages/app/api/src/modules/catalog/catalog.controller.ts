/**
 * Каталог (change add-catalog-admin, spec catalog): публичный каталог без входа,
 * чтение в админке для всех сотрудников, изменения — только администратор. Данные и аудит — CatalogRepository.
 */
import { Controller, HttpCode } from '@nestjs/common';
import { Route, In, type RouteIn } from '../../contract';
import { CatalogRepository } from '@ayon/repository';
import { Auth, Public, Staff, type AuthContext } from '../auth/auth.guard';

/** Читать каталог в админке может любой сотрудник. */
const ALL_STAFF = ['engineer', 'accountant', 'moderator', 'admin'] as const;

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogRepository) {}

  /** Без снятых тарифов и выключенных образов. Кэш — revalidate 60 с в кабинете, без Cache-Control. */
  @Public() @Route('GET /v1/catalog')
  get() {
    return this.catalog.publicCatalog();
  }
}

@Controller()
export class AdminCatalogController {
  constructor(private readonly catalog: CatalogRepository) {}

  @Staff(...ALL_STAFF) @Route('GET /v1/admin/catalog/plans')
  plans() {
    return this.catalog.listPlans();
  }

  @Staff('admin') @Route('POST /v1/admin/catalog/plans')
  createPlan(@In() i: RouteIn<'POST /v1/admin/catalog/plans'>, @Auth() a: AuthContext) {
    return this.catalog.createPlan(i.body, a.userId);
  }

  @Staff('admin') @Route('PATCH /v1/admin/catalog/plans/:id')
  updatePlan(@In() i: RouteIn<'PATCH /v1/admin/catalog/plans/:id'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    return this.catalog.updatePlan(id, i.body, a.userId);
  }

  @Staff('admin') @Route('DELETE /v1/admin/catalog/plans/:id') @HttpCode(204)
  async deletePlan(@In() i: RouteIn<'DELETE /v1/admin/catalog/plans/:id'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    await this.catalog.deletePlan(id, a.userId);
  }

  @Staff('admin') @Route('PUT /v1/admin/catalog/plans/:id/os')
  setPlanOs(@In() i: RouteIn<'PUT /v1/admin/catalog/plans/:id/os'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    return this.catalog.setPlanOs(id, i.body.osIds, a.userId);
  }

  @Staff(...ALL_STAFF) @Route('GET /v1/admin/catalog/os')
  os() {
    return this.catalog.listOs();
  }

  @Staff('admin') @Route('POST /v1/admin/catalog/os')
  createOs(@In() i: RouteIn<'POST /v1/admin/catalog/os'>, @Auth() a: AuthContext) {
    return this.catalog.createOs(i.body, a.userId);
  }

  @Staff('admin') @Route('PATCH /v1/admin/catalog/os/:id')
  updateOs(@In() i: RouteIn<'PATCH /v1/admin/catalog/os/:id'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    return this.catalog.updateOs(id, i.body, a.userId);
  }

  @Staff(...ALL_STAFF) @Route('GET /v1/admin/catalog/addons')
  addons() {
    return this.catalog.listAddons();
  }

  @Staff('admin') @Route('POST /v1/admin/catalog/addons')
  createAddon(@In() i: RouteIn<'POST /v1/admin/catalog/addons'>, @Auth() a: AuthContext) {
    return this.catalog.createAddon(i.body, a.userId);
  }

  @Staff('admin') @Route('PATCH /v1/admin/catalog/addons/:id')
  updateAddon(@In() i: RouteIn<'PATCH /v1/admin/catalog/addons/:id'>, @Auth() a: AuthContext) {
    const { id } = i.params;
    return this.catalog.updateAddon(id, i.body, a.userId);
  }

  @Staff(...ALL_STAFF) @Route('GET /v1/admin/catalog/discounts')
  discounts() {
    return this.catalog.listDiscounts();
  }

  @Staff('admin') @Route('PUT /v1/admin/catalog/discounts')
  setDiscounts(@In() i: RouteIn<'PUT /v1/admin/catalog/discounts'>, @Auth() a: AuthContext) {
    return this.catalog.setDiscounts(i.body.discounts, a.userId);
  }
}
