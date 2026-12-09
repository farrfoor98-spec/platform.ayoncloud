import { z } from 'zod';
import {
  AddonBody, AddonDto, AdminPlanDto, CatalogDto, DiscountDto, DiscountsBody, OsBody, OsDto, OsIdParams,
  PatchOsBody, PlanBody, PlanIdParams, PlanOsBody,
} from './catalog.schemas';

/** Маршруты каталога (change add-catalog-admin). Объединяются в ApiSchemas (src/index.ts). */
export const catalogRoutes = {
  'GET /v1/catalog': { response: CatalogDto },
  'GET /v1/admin/catalog/plans': { response: z.array(AdminPlanDto) },
  'POST /v1/admin/catalog/plans': { body: PlanBody, response: AdminPlanDto },
  'PATCH /v1/admin/catalog/plans/:id': { params: PlanIdParams, body: PlanBody, response: AdminPlanDto },
  'DELETE /v1/admin/catalog/plans/:id': { params: PlanIdParams, response: z.undefined() },
  'PUT /v1/admin/catalog/plans/:id/os': { params: PlanIdParams, body: PlanOsBody, response: AdminPlanDto },
  'GET /v1/admin/catalog/os': { response: z.array(OsDto) },
  'POST /v1/admin/catalog/os': { body: OsBody, response: OsDto },
  'PATCH /v1/admin/catalog/os/:id': { params: OsIdParams, body: PatchOsBody, response: OsDto },
  'GET /v1/admin/catalog/addons': { response: z.array(AddonDto) },
  'POST /v1/admin/catalog/addons': { body: AddonBody, response: AddonDto },
  'PATCH /v1/admin/catalog/addons/:id': { params: PlanIdParams, body: AddonBody, response: AddonDto },
  'GET /v1/admin/catalog/discounts': { response: z.array(DiscountDto) },
  'PUT /v1/admin/catalog/discounts': { body: DiscountsBody, response: z.array(DiscountDto) },
} as const;
