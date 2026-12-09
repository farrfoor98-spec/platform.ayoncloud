import type { DiskType, OsGroup, PlanStatus, ProductKind } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Каталог (change add-catalog-admin).

export const planStatusLabel: Dict<PlanStatus> = {
  on_sale: { ru: 'Продаётся', tg: 'Фурӯхта мешавад', en: 'On sale' },
  on_request: { ru: 'Под заказ', tg: 'Бо фармоиш', en: 'On request' },
  withdrawn: { ru: 'Снят', tg: 'Аз фурӯш гирифта шуд', en: 'Withdrawn' },
};

export const productKindLabel: Dict<ProductKind> = {
  vps: { ru: 'VPS', tg: 'VPS', en: 'VPS' },
  dedicated: { ru: 'Выделенный', tg: 'Ҷудогона', en: 'Dedicated' },
  domain: { ru: 'Домен', tg: 'Домен', en: 'Domain' },
};

export const diskTypeLabel: Dict<DiskType> = {
  nvme: { ru: 'NVMe', tg: 'NVMe', en: 'NVMe' },
  ssd: { ru: 'SSD', tg: 'SSD', en: 'SSD' },
  hdd: { ru: 'HDD', tg: 'HDD', en: 'HDD' },
};

export const osGroupLabel: Dict<OsGroup> = {
  os: { ru: 'Операционная система', tg: 'Системаи амалиётӣ', en: 'Operating system' },
  panel: { ru: 'Панель управления', tg: 'Панели идоракунӣ', en: 'Control panel' },
  app: { ru: 'Приложение', tg: 'Барнома', en: 'Application' },
};
