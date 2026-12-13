/**
 * Правила DNS-записей и серверов имён (spec domains → DNS records, Custom nameservers; design, решение 6).
 * Чистые функции: API отвечает dns_record_invalid с details.reason, текст у поля — из словаря.
 */
import { isIPv4, isIPv6 } from 'node:net';
import { AYON_NAMESERVERS, DNS_TTLS, type DnsRecordInvalidReason, type DnsRecordType } from '@ayon/types';

export interface DnsRecordInput { type: DnsRecordType; name: string; value: string; ttl: number; priority?: number | null }
export interface DnsRecordNormalized { type: DnsRecordType; name: string; value: string; ttl: number; priority: number | null }
export interface ExistingRecord { id: string; type: DnsRecordType; name: string }

export const DNS_TXT_MAX = 2048;
export const NS_MIN = 2;
export const NS_MAX = 4;

/** Метка имени: буквы, цифры, дефис; «_» — для служебных имён вроде _dmarc и селекторов DKIM. */
const LABEL = /^(?=.{1,63}$)[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/;
const HOST_LABEL = /^(?=.{1,63}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

const clean = (s: string) => (s ?? '').trim().toLowerCase().replace(/\.$/, '');

/** Имя хоста с хотя бы одной точкой: mail.example.tj. */
export function isValidHostname(host: string): boolean {
  const h = clean(host);
  if (!h || h.length > 253 || !h.includes('.')) return false;
  return h.split('.').every((l) => HOST_LABEL.test(l));
}

/** Имя записи: «@» (корень) или поддомен; пустое — тоже корень. */
function normalizeName(name: string): string | null {
  const n = clean(name);
  if (n === '' || n === '@') return '@';
  return n.split('.').every((l) => LABEL.test(l)) && n.length <= 253 ? n : null;
}

export type DnsValidation = { ok: true; record: DnsRecordNormalized } | { ok: false; reason: DnsRecordInvalidReason };

/**
 * Проверка записи перед сохранением. existing — записи домена; selfId — id изменяемой записи (её саму не считаем соседом).
 * CNAME не может быть на корне и не может соседствовать с другой записью того же имени (в обе стороны).
 */
export function validateRecord(input: DnsRecordInput, existing: ExistingRecord[], selfId?: string): DnsValidation {
  const name = normalizeName(input.name);
  if (name === null) return { ok: false, reason: 'name' };
  const raw = (input.value ?? '').trim();
  if (!raw) return { ok: false, reason: 'value' };
  if (!(DNS_TTLS as readonly number[]).includes(input.ttl)) return { ok: false, reason: 'ttl' };

  let value = raw;
  let priority: number | null = null;
  switch (input.type) {
    case 'A':
      if (!isIPv4(raw)) return { ok: false, reason: 'ipv4' };
      break;
    case 'AAAA':
      if (!isIPv6(raw)) return { ok: false, reason: 'ipv6' };
      value = raw.toLowerCase();
      break;
    case 'CNAME':
      if (name === '@') return { ok: false, reason: 'cname_root' };
      if (!isValidHostname(raw)) return { ok: false, reason: 'hostname' };
      value = clean(raw);
      break;
    case 'MX': {
      const p = input.priority;
      if (p === null || p === undefined || !Number.isInteger(p) || p < 0 || p > 65535) return { ok: false, reason: 'mx_priority' };
      if (!isValidHostname(raw)) return { ok: false, reason: 'hostname' };
      value = clean(raw);
      priority = p;
      break;
    }
    case 'TXT':
      if (raw.length > DNS_TXT_MAX) return { ok: false, reason: 'txt_length' };
      break;
  }

  const neighbours = existing.filter((r) => r.id !== selfId && r.name === name);
  if (input.type === 'CNAME' ? neighbours.length > 0 : neighbours.some((r) => r.type === 'CNAME')) {
    return { ok: false, reason: 'cname_conflict' };
  }
  return { ok: true, record: { type: input.type, name, value, ttl: input.ttl, priority } };
}

/** Свои серверы имён: от 2 до 4 разных имён хостов. */
export function validateNameservers(hosts: string[]): { ok: true; hosts: string[] } | { ok: false } {
  const list = (hosts ?? []).map(clean).filter(Boolean);
  if (list.length < NS_MIN || list.length > NS_MAX) return { ok: false };
  if (new Set(list).size !== list.length || !list.every(isValidHostname)) return { ok: false };
  return { ok: true, hosts: list };
}

/** Домен на серверах имён AYON: тогда записями управляет кабинет. */
export function usesAyonNameservers(ns: string[]): boolean {
  const set = new Set(ns.map(clean));
  return set.size === AYON_NAMESERVERS.length && AYON_NAMESERVERS.every((h) => set.has(h));
}
