import { z } from 'zod';

export const RegionStatus = z.enum(['live', 'build', 'plan', 'off']);
export type RegionStatus = z.infer<typeof RegionStatus>;
