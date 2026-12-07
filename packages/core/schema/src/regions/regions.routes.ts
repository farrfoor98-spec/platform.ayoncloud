import { z } from 'zod';
import { RegionStatus } from '@ayon/types';
import { RegionDto } from './regions.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const regionsRoutes = {
  'GET /v1/regions': { response: z.array(RegionDto) },
  'PATCH /v1/admin/regions/:id': { params: z.object({ id: z.string() }), body: z.object({ status: RegionStatus, launchNote: z.string().nullable().optional() }), response: RegionDto },
} as const;
