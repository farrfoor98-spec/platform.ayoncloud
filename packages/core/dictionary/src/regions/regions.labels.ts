import type { RegionStatus } from '@ayon/types';
import type { Dict } from '../shared';

export const regionStatusLabel: Dict<RegionStatus> = {
  live: { ru: 'Работает', tg: 'Кор мекунад', en: 'Live' },
  build: { ru: 'Строится', tg: 'Сохта мешавад', en: 'Coming soon' },
  plan: { ru: 'Планируется', tg: 'Ба нақша гирифта шудааст', en: 'Planned' },
  off: { ru: 'Скрыт', tg: 'Пинҳон', en: 'Hidden' },
};
