/**
 * @Route('PATCH /v1/admin/regions/:id') — метод и полный путь из ключа ApiSchemas; неизвестный ключ — ошибка типа.
 * @ServiceRoute — служебный маршрут вне карты (healthz, вебхук Telegram, скачивание вложения): без проверки контракта.
 */
import { applyDecorators, RequestMapping, RequestMethod, SetMetadata } from '@nestjs/common';
import type { RouteKey } from './route.types';

/** Метаданные обработчика: ключ ApiSchemas или null у служебного маршрута. */
export const ROUTE_KEY = 'ayon:route';

const METHODS = { GET: RequestMethod.GET, POST: RequestMethod.POST, PUT: RequestMethod.PUT, PATCH: RequestMethod.PATCH, DELETE: RequestMethod.DELETE } as const;
type Method = keyof typeof METHODS;

function mapping(method: Method, path: string) {
  return RequestMapping({ method: METHODS[method], path });
}

export function Route<K extends RouteKey>(key: K) {
  const i = key.indexOf(' ');
  return applyDecorators(mapping(key.slice(0, i) as Method, key.slice(i + 1)), SetMetadata(ROUTE_KEY, key));
}

export function ServiceRoute(method: Method, path: string) {
  return applyDecorators(mapping(method, path), SetMetadata(ROUTE_KEY, null));
}
