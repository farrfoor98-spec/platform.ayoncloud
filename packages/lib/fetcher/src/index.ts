/**
 * Типизированный HTTP-клиент поверх карты схем.
 * Карта: { 'GET /orders/:id': { params, query, body, response } } — каждое поле zod-схема.
 * Ничего не знает о хостинге: проект передаёт свою карту.
 */
import { z, type ZodTypeAny } from 'zod';

export interface RouteSchema {
  params?: ZodTypeAny;
  query?: ZodTypeAny;
  body?: ZodTypeAny;
  response: ZodTypeAny;
}
export type RouteMap = Record<string, RouteSchema>;

type In<R extends RouteSchema> =
  (R['params'] extends ZodTypeAny ? { params: z.input<R['params']> } : {}) &
  (R['query'] extends ZodTypeAny ? { query?: z.input<R['query']> } : {}) &
  (R['body'] extends ZodTypeAny ? { body: z.input<R['body']> } : {});

export class FetchError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) { super(`HTTP ${status}`); }
}

/** Функция вызова API по карте схем. Именованный тип — чтобы .d.ts потребителей ссылался на него, а не разворачивал всю карту (TS7056). */
export type Fetcher<M extends RouteMap> = <K extends keyof M & string>(route: K, input: In<M[K]>, init?: { signal?: AbortSignal }) => Promise<z.output<M[K]['response']>>;

export function createFetcher<M extends RouteMap>(routes: M, opts: { baseUrl: string; headers?: () => Record<string, string> }): Fetcher<M> {
  /** signal — отмена запроса (например, устаревший расчёт цены). */
  return async function call<K extends keyof M & string>(route: K, input: In<M[K]>, init: { signal?: AbortSignal } = {}): Promise<z.output<M[K]['response']>> {
    const [method, pattern] = route.split(' ');
    const i = input as { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
    const path = pattern.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(String(i.params?.[k] ?? '')));
    const qs = i.query ? '?' + new URLSearchParams(i.query).toString() : '';
    // Файл (multipart) уходит как есть: заголовок с границей ставит сам fetch.
    const isForm = typeof FormData !== 'undefined' && i.body instanceof FormData;
    const res = await fetch(opts.baseUrl + path + qs, {
      method,
      credentials: 'include',
      signal: init.signal,
      headers: isForm ? { ...(opts.headers?.() ?? {}) } : { 'content-type': 'application/json', ...(opts.headers?.() ?? {}) },
      body: i.body === undefined ? undefined : isForm ? (i.body as FormData) : JSON.stringify(routes[route].body?.parse(i.body) ?? i.body),
    });
    // 202/204 и пустое тело — undefined.
    const text = res.status === 204 ? '' : await res.text();
    const json: unknown = text ? JSON.parse(text) : undefined;
    if (!res.ok) throw new FetchError(res.status, json);
    return routes[route].response.parse(json);
  };
}
