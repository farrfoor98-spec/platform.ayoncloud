/** @In() — вход маршрута, уже разобранный ContractInterceptor: `update(@In() i: RouteIn<'PATCH /v1/admin/regions/:id'>)`. */
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface ContractRequest extends Request { contractInput?: { params: unknown; query: unknown; body: unknown } }

export const In = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<ContractRequest>().contractInput);
