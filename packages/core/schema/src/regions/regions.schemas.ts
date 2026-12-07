import { z } from 'zod';
import { RegionStatus } from '@ayon/types';

export const RegionDto = z.object({ id: z.string(), name: z.string(), lat: z.number(), lon: z.number(), status: RegionStatus, launchNote: z.string().nullable() });
