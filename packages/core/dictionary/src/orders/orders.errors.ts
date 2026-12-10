import type { OrderErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Оформление заказа (change add-vps-ordering). Тексты — точные формулировки из specs/ordering.

export const orderErrorText: Dict<OrderErrorCode> = {
  os_unavailable: { ru: 'Эта ОС недоступна для выбранного тарифа', tg: 'Ин СА барои тарифи интихобшуда дастрас нест', en: 'This OS is not available for the selected plan' },
  addon_unavailable: { ru: 'Это дополнение больше недоступно', tg: 'Ин илова дигар дастрас нест', en: 'This add-on is no longer available' },
  hostname_invalid: { ru: 'Латиница в нижнем регистре, цифры и дефис, до 63 символов', tg: 'Ҳарфҳои хурди лотинӣ, рақамҳо ва дефис, то 63 аломат', en: 'Lowercase Latin letters, digits and hyphens, up to 63 characters' },
};
