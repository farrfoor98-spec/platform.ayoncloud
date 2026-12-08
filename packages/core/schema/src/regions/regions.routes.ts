import { z } from 'zod';
import { PatchRegionBody, RegionDto, RegionIdParams } from './regions.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const regionsRoutes = {
  'GET /v1/regions': { response: z.array(RegionDto) },
  'GET /v1/admin/regions': { response: z.array(RegionDto) },
  'PATCH /v1/admin/regions/:id': { params: RegionIdParams, body: PatchRegionBody, response: RegionDto },
} as const;
