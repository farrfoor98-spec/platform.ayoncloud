import type { AccountReviewStatus } from '@ayon/types';
import type { Dict } from '../shared';

export const accountReviewStatusLabel: Dict<AccountReviewStatus> = {
  pending: { ru: 'На проверке', tg: 'Дар санҷиш', en: 'Under review' },
  returned: { ru: 'Нужно исправить', tg: 'Ислоҳ лозим', en: 'Needs changes' },
  approved: { ru: 'Проверен', tg: 'Санҷида шуд', en: 'Verified' },
};
