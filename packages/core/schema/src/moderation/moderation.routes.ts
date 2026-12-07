import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import { AccountProfileBody, AccountProfileDto, ReviewQueueItemDto, ReturnReviewBody } from './moderation.schemas';

/** Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts). */
export const moderationRoutes = {
  /** Данные текущего аккаунта (X-Account-Id) для формы исправления; показ паспорта пишется в аудит. */
  'GET /v1/accounts/current/profile': { response: AccountProfileDto },
  'PUT /v1/accounts/current/profile': { body: AccountProfileBody, response: z.undefined() },
  'POST /v1/accounts/current/submit': { response: z.undefined() },
  // --- админка: проверка клиентов (модератор, администратор)
  'GET /v1/admin/reviews': { response: z.array(ReviewQueueItemDto) },
  'GET /v1/admin/reviews/:id': { params: IdParams, response: AccountProfileDto },
  'POST /v1/admin/reviews/:id/approve': { params: IdParams, response: z.undefined() },
  'POST /v1/admin/reviews/:id/return': { params: IdParams, body: ReturnReviewBody, response: z.undefined() },
} as const;
