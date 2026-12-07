/**
 * @ayon/sdk — типизированный клиент API AYON cloud.
 * Им пользуются web и admin, а на этапе 2 — мобильное приложение, CLI и реселлеры.
 *   const ayon = createAyonClient({ baseUrl: 'https://api.ayon…' });
 *   const services = await ayon('GET /v1/services', {});
 * В браузере сессия — cookie HttpOnly (credentials: 'include'); на сервере Next.js передайте её в token().
 * Раскладка: src/client/ (клиент), src/errors/ (разбор ошибок API).
 */
export * from './client';
export * from './errors';
export { ApiSchemas } from '@ayon/schema';
export { FetchError } from '@ayon/lib-fetcher';
