/**
 * Свой PowerDNS (change add-domain-ordering, решение 5). HTTP API authoritative-сервера:
 * зона пересобирается целиком — REPLACE нужных наборов записей и DELETE лишних, поэтому повтор вызова безопасен.
 * Ключ API не попадает ни в текст ошибки, ни в лог.
 */
import type { DnsProvider, DnsZone } from '@ayon/domain';
import type { DnsRecordType } from '@ayon/types';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  Promise<{ status: number; json(): Promise<unknown> }>;

export interface PowerDnsConfig {
  /** http://pdns-primary:8081 (PDNS_API_URL). */
  apiUrl: string;
  /** PDNS_API_KEY. */
  apiKey: string;
  serverId?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

interface RRSet { name: string; type: string; ttl?: number; changetype: 'REPLACE' | 'DELETE'; records?: { content: string; disabled: boolean }[] }

const dot = (s: string) => (s.endsWith('.') ? s : `${s}.`);

/** TXT: в кавычках, с экранированием; длиннее 255 символов — несколькими строками подряд (RFC 1035). */
export function txtContent(value: string): string {
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += 255) parts.push(value.slice(i, i + 255));
  return (parts.length ? parts : ['']).map((p) => `"${p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(' ');
}

/** Содержимое записи в формате PowerDNS. */
export function recordContent(type: DnsRecordType, value: string, priority: number | null): string {
  switch (type) {
    case 'CNAME': return dot(value);
    case 'MX': return `${priority ?? 0} ${dot(value)}`;
    case 'TXT': return txtContent(value);
    default: return value;
  }
}

/** Наборы записей зоны: одно имя и тип — один набор; NS на корне — серверы имён AYON. */
export function desiredRRSets(zone: DnsZone): RRSet[] {
  const apex = dot(zone.fqdn);
  const sets = new Map<string, RRSet>();
  for (const r of zone.records) {
    const name = r.name === '@' ? apex : `${r.name}.${apex}`;
    const key = `${name}|${r.type}`;
    const set = sets.get(key) ?? { name, type: r.type, ttl: r.ttl, changetype: 'REPLACE' as const, records: [] };
    set.ttl = Math.min(set.ttl ?? r.ttl, r.ttl);
    set.records!.push({ content: recordContent(r.type, r.value, r.priority), disabled: false });
    sets.set(key, set);
  }
  sets.set(`${apex}|NS`, { name: apex, type: 'NS', ttl: 86400, changetype: 'REPLACE', records: zone.nameservers.map((n) => ({ content: dot(n), disabled: false })) });
  return [...sets.values()];
}

export class PowerDnsProvider implements DnsProvider {
  readonly id = 'powerdns';

  constructor(private readonly cfg: PowerDnsConfig) {}

  async syncZone(zone: DnsZone): Promise<void> {
    const apex = dot(zone.fqdn);
    const desired = desiredRRSets(zone);
    const current = await this.call('GET', `/zones/${apex}`);
    if (current.status === 404) {
      const created = await this.call('POST', '/zones', { name: apex, kind: 'Master', nameservers: [], rrsets: desired.map(({ changetype: _c, ...s }) => s) });
      this.ok(created, 'create zone');
      return this.notify(apex);
    }
    this.ok(current, 'read zone');
    const existing = ((current.body as { rrsets?: { name: string; type: string }[] }).rrsets ?? []);
    const want = new Set(desired.map((s) => `${s.name}|${s.type}`));
    const stale: RRSet[] = existing
      .filter((s) => s.type !== 'SOA' && !want.has(`${s.name}|${s.type}`))
      .map((s) => ({ name: s.name, type: s.type, changetype: 'DELETE' }));
    this.ok(await this.call('PATCH', `/zones/${apex}`, { rrsets: [...desired, ...stale] }), 'update zone');
    await this.notify(apex);
  }

  /**
   * Сразу разослать NOTIFY вторичным: иначе первичный заметит новую версию зоны только в своём цикле (раз в минуту).
   * Не получилось — не ошибка: вторичный всё равно сверит SOA по refresh.
   */
  private async notify(apex: string) {
    await this.call('PUT', `/zones/${apex}/notify`).catch(() => undefined);
  }

  async deleteZone(fqdn: string): Promise<void> {
    const r = await this.call('DELETE', `/zones/${dot(fqdn)}`);
    if (r.status !== 404) this.ok(r, 'delete zone');
  }

  private ok(r: { status: number }, what: string) {
    if (r.status < 200 || r.status >= 300) throw new Error(`PowerDNS: ${what} → HTTP ${r.status}`);
  }

  private async call(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
    if (!this.cfg.apiUrl || !this.cfg.apiKey) throw new Error('PowerDNS не настроен: PDNS_API_URL и PDNS_API_KEY');
    const doFetch = this.cfg.fetch ?? (fetch as unknown as FetchLike);
    const url = `${this.cfg.apiUrl.replace(/\/$/, '')}/api/v1/servers/${this.cfg.serverId ?? 'localhost'}${path}`;
    let res: { status: number; json(): Promise<unknown> };
    try {
      res = await doFetch(url, {
        method,
        headers: { 'x-api-key': this.cfg.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new Error(`PowerDNS недоступен: ${e instanceof Error ? e.name : 'network error'}`);
    }
    const parsed = res.status === 204 ? null : await res.json().catch(() => null);
    return { status: res.status, body: parsed };
  }
}
