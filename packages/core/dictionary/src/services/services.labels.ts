import type { ServiceStatus } from '@ayon/types';
import type { Dict } from '../shared';

export const serviceStatusLabel: Dict<ServiceStatus> = {
  pending: { ru: 'Ожидает выдачи', tg: 'Интизори додан', en: 'Pending' },
  provisioning: { ru: 'Устанавливается', tg: 'Насб мешавад', en: 'Provisioning' },
  active: { ru: 'Работает', tg: 'Кор мекунад', en: 'Running' },
  suspended: { ru: 'Приостановлен', tg: 'Боздошта шуд', en: 'Suspended' },
  terminated: { ru: 'Удалён', tg: 'Нест карда шуд', en: 'Terminated' },
  failed: { ru: 'Ошибка выдачи', tg: 'Хатои додан', en: 'Provisioning failed' },
};
