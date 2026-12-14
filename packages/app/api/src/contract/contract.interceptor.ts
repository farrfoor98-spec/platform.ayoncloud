/**
 * Проверка контракта маршрута (spec api-contract).
 * До обработчика: params, query, body по схеме → req.contractInput (req.query в Express 5 только для чтения).
 * После: ответ в том виде, в каком его получит клиент (после JSON); несовпадение — журнал без значений,
 * вне production — ещё и 500 internal. Клиенту уходит исходный ответ обработчика.
 */
import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { defer, map, type Observable } from 'rxjs';
import { ZodAny, ZodUnknown, type ZodTypeAny } from 'zod';
import { ApiSchemas } from '@ayon/schema';
import { AppError } from '@ayon/lib-errors';
import { createLogger } from '@ayon/lib-logger';
import { ROUTE_KEY } from './route.decorator';
import type { RouteKey } from './route.types';
import { parseInput } from './input.parse';
import type { ContractRequest } from './input.decorator';

interface RouteSchema { params?: ZodTypeAny; query?: ZodTypeAny; body?: ZodTypeAny; response: ZodTypeAny }

const log = createLogger('api');

@Injectable()
export class ContractInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const key = ctx.getType() === 'http' ? this.reflector.get<RouteKey | null | undefined>(ROUTE_KEY, ctx.getHandler()) : undefined;
    if (!key) return next.handle();
    const route = (ApiSchemas as Record<string, RouteSchema>)[key];
    const http = ctx.switchToHttp();
    const req = http.getRequest<ContractRequest>();
    const res = http.getResponse<Response>();
    return defer(() => {
      // Multipart разбирает FileInterceptor уровня маршрута — позже этого места; файл проверяет сервис.
      const multipart = !!req.is('multipart/form-data');
      req.contractInput = {
        params: route.params ? parseInput(route.params, req.params) : undefined,
        query: route.query ? parseInput(route.query, req.query) : undefined,
        body: route.body && !multipart ? parseInput(route.body, req.body) : undefined,
      };
      return next.handle().pipe(map((value) => {
        if (!res.headersSent && !(route.response instanceof ZodUnknown) && !(route.response instanceof ZodAny)) checkResponse(key, route.response, value);
        return value;
      }));
    });
  }
}

/** Только маршрут, пути и коды zod: message и received могут содержать значения (телефон, код). */
export function checkResponse(key: string, schema: ZodTypeAny, value: unknown) {
  const wire = value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const r = schema.safeParse(wire);
  if (r.success) return;
  log.error('contract_response_mismatch', { route: key, issues: r.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })) });
  if (process.env.NODE_ENV !== 'production') throw new AppError('internal', 'internal error', 500);
}
