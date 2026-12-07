import { z } from 'zod';
import { ServiceStatus, Capability } from '@ayon/types';

export const ServiceDto = z.object({
  id: z.string().uuid(), name: z.string(), kind: z.enum(['vps', 'dedicated', 'domain']),
  status: ServiceStatus, regionId: z.string().nullable(), ipv4: z.string().nullable(),
  paidUntil: z.string().datetime().nullable(), capabilities: z.array(Capability),
});
