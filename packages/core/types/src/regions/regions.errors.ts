import { z } from 'zod';

/** Коды ошибок регионов (change add-regions). Текст для человека — в @ayon/dictionary (regionErrorText). */
export const RegionErrorCode = z.enum(['region_unavailable', 'launch_note_too_long']);
export type RegionErrorCode = z.infer<typeof RegionErrorCode>;
