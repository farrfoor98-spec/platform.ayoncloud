import { connect } from 'node:net';
import type { Registrar, RegistrarOutcome } from '@ayon/domain';

export interface ManualRegistrarConfig {
  /** WHOIS-сервер реестра .tj (REGISTRY_WHOIS_HOST). Пусто — проверка всегда «Проверим вручную». */
  whoisHost?: string;
  whoisPort?: number;
  /** Сколько ждать ответа реестра (spec domains → Availability search: 5 секунд). */
  timeoutMs?: number;
  /** Сколько помнить ответ, чтобы не упираться в лимиты WHOIS (design, решение 8). */
  cacheMs?: number;
}

type Availability = boolean | 'unknown';

/**
 * Ответ WHOIS → свободно ли имя. «No match» / «not found» — свободно; есть сведения о регистрации — занято;
 * пустой или непонятный ответ — unknown («Проверим вручную»). Формат реестра .tj уточняется на staging (design, Open Questions).
 */
export function parseWhoisAvailability(text: string): Availability {
  const t = (text ?? '').trim();
  if (!t) return 'unknown';
  if (/no match|not found|no entries found|no data found|no object found|status:\s*(free|available)|is available/i.test(t)) return true;
  if (/domain name:|domain:|registrar:|registrant|creat(ed|ion) date|expir(y|ation|es)|status:\s*(active|ok|registered)|nserver:|name server:/i.test(t)) return false;
  return 'unknown';
}

/** Этап 1: доступность — по WHOIS реестра; регистрацию, продление и смену NS делает сотрудник в панели реестра .tj. */
export class ManualRegistrar implements Registrar {
  readonly id = 'manual';
  private readonly cache = new Map<string, { value: Availability; until: number }>();
  private readonly cfg: Required<ManualRegistrarConfig>;

  constructor(cfg: ManualRegistrarConfig = {}) {
    this.cfg = { whoisHost: cfg.whoisHost ?? '', whoisPort: cfg.whoisPort ?? 43, timeoutMs: cfg.timeoutMs ?? 5000, cacheMs: cfg.cacheMs ?? 60_000 };
  }

  async checkAvailability(fqdns: string[]): Promise<Record<string, Availability>> {
    const entries = await Promise.all(fqdns.map(async (d) => [d, await this.check(d)] as const));
    return Object.fromEntries(entries);
  }

  async register(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }
  async renew(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }
  async setNameservers(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }

  private async check(fqdn: string): Promise<Availability> {
    if (!this.cfg.whoisHost) return 'unknown';
    const now = Date.now();
    const hit = this.cache.get(fqdn);
    if (hit && hit.until > now) return hit.value;
    const value = parseWhoisAvailability(await this.query(fqdn));
    // «Не ответил» не кэшируем: следующий поиск снова спросит реестр.
    if (value !== 'unknown') this.cache.set(fqdn, { value, until: now + this.cfg.cacheMs });
    return value;
  }

  /** Один запрос WHOIS (TCP 43): имя + CRLF, ответ — до закрытия соединения. Таймаут или ошибка — пустая строка. */
  private query(fqdn: string): Promise<string> {
    return new Promise((resolve) => {
      let data = '';
      let done = false;
      const finish = (s: string) => { if (!done) { done = true; clearTimeout(timer); socket.destroy(); resolve(s); } };
      const socket = connect({ host: this.cfg.whoisHost, port: this.cfg.whoisPort }, () => socket.write(`${fqdn}\r\n`));
      const timer = setTimeout(() => finish(''), this.cfg.timeoutMs);
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => { data += chunk; if (data.length > 64 * 1024) finish(data); });
      socket.on('end', () => finish(data));
      socket.on('error', () => finish(''));
    });
  }
}
