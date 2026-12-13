/**
 * Имя домена (change add-domain-ordering, spec domains → Domain name rules).
 * Метка — латиница, цифры, дефис, 2–63 символа, без дефиса по краям; зона — .tj или .com.tj.
 */
import { AppError } from '@ayon/lib-errors';
import { DomainZone } from '@ayon/types';

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;
/** Длинная зона раньше короткой: «pamir.com.tj» — это метка «pamir» в .com.tj, а не «pamir.com» в .tj. */
const ZONES = [...DomainZone.options].sort((a, b) => b.length - a.length);

const fail = (code: 'domain_name_invalid' | 'domain_zone_unsupported') => new AppError(code, code, 400, { fields: { q: code } });

/** Метка без зоны из ввода клиента: «Pamir-Trade.TJ» → «pamir-trade». Зона в вводе не ограничивает поиск — проверяются все зоны. */
export function normalizeDomainName(input: string): string {
  let s = (input ?? '').trim().toLowerCase().replace(/\.$/, '');
  const zone = ZONES.find((z) => s.endsWith(z));
  if (zone) s = s.slice(0, -zone.length);
  else if (s.includes('.')) throw fail('domain_zone_unsupported');
  if (!LABEL.test(s)) throw fail('domain_name_invalid');
  return s;
}

/** Зона полного имени или null: «pamir.com.tj» → «.com.tj». */
export function zoneOf(fqdn: string): DomainZone | null {
  return ZONES.find((z) => fqdn.endsWith(z) && LABEL.test(fqdn.slice(0, -z.length))) ?? null;
}

/** Удалённый из реестра домен переименовывается, чтобы уникальный fqdn не мешал зарегистрировать имя снова (design, решение 1). */
export const DELETED_FQDN_MARK = '#deleted-';
export const deletedFqdn = (fqdn: string, domainId: string) => `${fqdn}${DELETED_FQDN_MARK}${domainId}`;
export const isDeletedFqdn = (fqdn: string) => fqdn.includes(DELETED_FQDN_MARK);
/** Имя для показа: у удалённого — без служебного хвоста. */
export const displayFqdn = (fqdn: string) => fqdn.split(DELETED_FQDN_MARK)[0];
