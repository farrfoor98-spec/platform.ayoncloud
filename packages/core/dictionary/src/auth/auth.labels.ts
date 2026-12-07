import type { StaffRole } from '@ayon/types';
import type { Dict } from '../shared';

export const staffRoleLabel: Dict<StaffRole> = {
  engineer: { ru: 'Инженер', tg: 'Муҳандис', en: 'Engineer' },
  accountant: { ru: 'Бухгалтер', tg: 'Муҳосиб', en: 'Accountant' },
  moderator: { ru: 'Модератор', tg: 'Модератор', en: 'Moderator' },
  admin: { ru: 'Администратор', tg: 'Администратор', en: 'Administrator' },
};
