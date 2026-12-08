import { z } from 'zod';
import { RegionStatus } from '@ayon/types';

export const RegionDto = z.object({ id: z.string(), name: z.string(), lat: z.number(), lon: z.number(), status: RegionStatus, launchNote: z.string().nullable() });

/** id региона — короткий код ('dyu', 'khj'), не uuid. */
export const RegionIdParams = z.object({ id: z.string().min(1).max(40) });

/**
 * Правка региона администратором (spec regions). launchNote: не передан — не меняется, пустой — удаляется.
 * Длиннее 60 символов — validation_failed с полем launchNote: launch_note_too_long.
 */
export const PatchRegionBody = z.object({
  status: RegionStatus,
  launchNote: z.string().max(60, { message: 'launch_note_too_long' }).nullable().optional(),
});
