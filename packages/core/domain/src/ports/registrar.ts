export type RegistrarOutcome = { status: 'done'; expiresAt?: Date } | { status: 'waiting_human' } | { status: 'failed'; error: string };
/** Порт регистратора доменов. Реализации: registrar-manual (этап 1), registrar-epp (этап 2). */
export interface Registrar {
  readonly id: string;
  checkAvailability(fqdns: string[]): Promise<Record<string, boolean | 'unknown'>>;
  register(fqdn: string, years: number, contact: Record<string, unknown>, nameservers: string[]): Promise<RegistrarOutcome>;
  renew(fqdn: string, years: number): Promise<RegistrarOutcome>;
  setNameservers(fqdn: string, ns: string[]): Promise<RegistrarOutcome>;
}
