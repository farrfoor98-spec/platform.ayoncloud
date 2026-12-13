'use client';
/** Домены клиента (change add-domain-ordering): загрузка, статус с цветом, подписи ошибок записей и данных владельца. */
import { Badge, type Tone } from '@ayon/ui';
import { authError, dnsRecordReasonText, domainStatusLabel, registrantMissingText } from '@ayon/dictionary';
import type { DomainStatus, DnsRecordInvalidReason, RegistrantField } from '@ayon/types';
import { apiError } from '@ayon/sdk';
import { LOCALE, ayon } from './api';

export const loadDomains = () => ayon('GET /v1/domains', {});
export const loadDomain = (id: string) => ayon('GET /v1/domains/:id', { params: { id } });
export const loadRecords = (id: string) => ayon('GET /v1/domains/:id/records', { params: { id } });
export type DomainItem = Awaited<ReturnType<typeof loadDomains>>[number];
export type DnsRecord = Awaited<ReturnType<typeof loadRecords>>[number];
export type SearchResult = Awaited<ReturnType<typeof searchDomains>>['results'][number];
export const searchDomains = (q: string) => ayon('GET /v1/domains/search', { query: { q } });

const tone: Record<DomainStatus, Tone> = { registering: 'work', active: 'ok', expiring: 'warn', expired: 'bad', deleted: 'mute', not_registered: 'mute' };
export function DomainStatusBadge({ status }: { status: DomainStatus }) {
  return <Badge tone={tone[status]}>{domainStatusLabel[status][LOCALE]}</Badge>;
}

/** Ошибка записи: причина из details.reason — текст у своего поля (spec domains → DNS records). */
export function recordError(e: unknown): { fields: Record<string, string>; message: string } {
  const info = apiError(e);
  const reason = info.details?.reason as DnsRecordInvalidReason | undefined;
  if (info.code === 'dns_record_invalid' && reason && dnsRecordReasonText[reason]) {
    const field = Object.keys(info.details?.fields ?? {})[0] ?? 'value';
    return { fields: { [field]: dnsRecordReasonText[reason][LOCALE] }, message: '' };
  }
  return { fields: {}, message: authError(info.code, LOCALE) };
}

/** registrant_incomplete: подсказка по первому пропущенному полю (design, решение 7). */
export function registrantHint(e: unknown): string | null {
  const info = apiError(e);
  if (info.code !== 'registrant_incomplete') return null;
  const first = (info.details?.missing as RegistrantField[] | undefined)?.[0];
  return first ? registrantMissingText[first][LOCALE] : authError(info.code, LOCALE);
}

/** Дней до окончания (вверх, по суткам) — для «истекает через N дн.». */
export const daysLeft = (iso: string, now = Date.now()) => Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
