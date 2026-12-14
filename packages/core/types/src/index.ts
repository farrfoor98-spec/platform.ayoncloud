/**
 * Общие типы для api, worker, web и admin.
 * Правило: всё, что видит клиент или пишет админ, описано здесь один раз.
 * Раскладка: src/<область>/<область>.<вид>.ts (types, errors), общее — в shared/.
 */
export * from './shared';
export * from './orders';
export * from './billing';
export * from './services';
export * from './regions';
export * from './catalog';
export * from './outbox';
export * from './auth';
export * from './moderation';
export * from './notifications';
export * from './accounts';
export * from './domains';
export * from './support';
export * from './clients';
export * from './two-factor';
