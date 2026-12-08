import type { RegionErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Регионы (change add-regions). Тексты ошибок — точные формулировки из specs/regions.

export const regionErrorText: Dict<RegionErrorCode> = {
  region_unavailable: { ru: 'Регион пока недоступен для заказа', tg: 'Минтақа ҳоло барои фармоиш дастрас нест', en: 'This region is not available for ordering yet' },
  launch_note_too_long: { ru: 'Не длиннее 60 символов', tg: 'На зиёда аз 60 аломат', en: 'No more than 60 characters' },
};
