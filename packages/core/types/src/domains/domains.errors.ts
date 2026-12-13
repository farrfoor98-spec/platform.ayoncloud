import { z } from 'zod';

/** Коды ошибок доменов и DNS (change add-domain-ordering). Текст для человека — в @ayon/dictionary (domainErrorText). */
export const DomainErrorCode = z.enum([
  'domain_name_invalid',
  'domain_zone_unsupported',
  'domain_search_limited',
  'domain_taken',
  'registrant_incomplete',
  'domain_not_renewable',
  'domain_not_expired',
  'domain_expiry_invalid',
  'dns_record_invalid',
  'dns_external_ns',
  'dns_not_ready',
  'dns_nameservers_invalid',
  'task_already_done',
]);
export type DomainErrorCode = z.infer<typeof DomainErrorCode>;
