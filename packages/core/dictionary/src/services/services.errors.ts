import type { ServiceErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Услуги и выдача (change add-manual-provisioning). Тексты — из specs/service-provisioning.

export const serviceErrorText: Dict<ServiceErrorCode> = {
  service_not_found: { ru: 'Сервер не найден', tg: 'Сервер ёфт нашуд', en: 'Server not found' },
  provisioning_task_done: { ru: 'Доступ по этой задаче уже выдан', tg: 'Дастрасӣ аз рӯи ин вазифа аллакай дода шудааст', en: 'Access for this task has already been issued' },
};
