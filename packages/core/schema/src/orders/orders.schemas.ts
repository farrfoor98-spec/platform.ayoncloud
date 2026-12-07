import { z } from 'zod';
import { OrderStatus } from '@ayon/types';

export const CreateVpsOrderBody = z.object({
  planId: z.string().uuid(),
  regionId: z.string().min(1),
  osTemplateId: z.string().min(1),
  periodMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
  hostname: z.string().regex(/^[a-z0-9-]{1,63}$/),
  addonIds: z.array(z.string().uuid()).default([]),
  sshKeyId: z.string().uuid().optional(),
});

export const OrderDto = z.object({
  id: z.string().uuid(), number: z.number().int(), status: OrderStatus,
  total: z.number().int(), invoiceNumber: z.number().int().nullable(),
});
