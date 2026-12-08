import type { RegionStatus } from '@ayon/types';

/** Регион, как его видят API и экраны (координаты — числа). */
export interface Region { id: string; name: string; lat: number; lon: number; status: RegionStatus; launchNote: string | null }

/** Правка региона администратором: что не передано — не меняется. */
export interface RegionPatch { status: RegionStatus; launchNote?: string | null }
