/** Типы маршрутов по карте ApiSchemas (change add-api-contract, spec api-contract). */
import type { z, ZodTypeAny } from 'zod';
import type { ApiSchemas } from '@ayon/schema';

/** Ключ маршрута: 'PATCH /v1/admin/regions/:id'. */
export type RouteKey = keyof ApiSchemas & string;

type Part<K extends RouteKey, F extends 'params' | 'query' | 'body'> =
  ApiSchemas[K] extends { [P in F]: infer T extends ZodTypeAny } ? z.output<T> : undefined;

export type RouteParams<K extends RouteKey> = Part<K, 'params'>;
export type RouteQuery<K extends RouteKey> = Part<K, 'query'>;
export type RouteBody<K extends RouteKey> = Part<K, 'body'>;
/** Разобранный вход маршрута — то, что отдаёт @In(). */
export interface RouteIn<K extends RouteKey> { params: RouteParams<K>; query: RouteQuery<K>; body: RouteBody<K> }
/** Что обработчик должен вернуть (до JSON). */
export type RouteOut<K extends RouteKey> = z.input<ApiSchemas[K]['response']>;
