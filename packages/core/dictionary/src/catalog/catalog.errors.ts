import type { CatalogErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Каталог (change add-catalog-admin). Тексты — точные формулировки из specs/catalog. {total} — сумма в сомони.

export const catalogErrorText: Dict<CatalogErrorCode> = {
  plan_in_use: { ru: 'По тарифу есть заказы или услуги — его можно только снять с продажи', tg: 'Аз рӯи тариф фармоишҳо ё хизматрасониҳо ҳастанд — онро танҳо аз фурӯш гирифтан мумкин аст', en: 'This plan has orders or services — it can only be withdrawn from sale' },
  price_changed: { ru: 'Цена изменилась: теперь {total} сомони', tg: 'Нарх тағйир ёфт: ҳоло {total} сомонӣ', en: 'The price has changed: now {total} somoni' },
  plan_unavailable: { ru: 'Тариф больше не продаётся', tg: 'Тариф дигар фурӯхта намешавад', en: 'This plan is no longer on sale' },
  code_taken: { ru: 'Такой код уже есть', tg: 'Чунин рамз аллакай ҳаст', en: 'This code is already in use' },
  price_positive: { ru: 'Цена должна быть больше нуля', tg: 'Нарх бояд аз сифр зиёд бошад', en: 'Price must be greater than zero' },
  cpu_out_of_range: { ru: 'От 1 до 128', tg: 'Аз 1 то 128', en: 'From 1 to 128' },
  ram_out_of_range: { ru: 'От 1 до 2048', tg: 'Аз 1 то 2048', en: 'From 1 to 2048' },
  disk_out_of_range: { ru: 'От 10 до 100000', tg: 'Аз 10 то 100000', en: 'From 10 to 100000' },
  disks_count: { ru: 'От 1 до 24 дисков', tg: 'Аз 1 то 24 диск', en: 'From 1 to 24 disks' },
  discount_out_of_range: { ru: 'Скидка — от 0 до 50%', tg: 'Тахфиф — аз 0 то 50%', en: 'Discount must be from 0 to 50%' },
  tld_invalid: { ru: 'Суффикс в формате .tj или .com.tj', tg: 'Пасванд дар шакли .tj ё .com.tj', en: 'Use a suffix like .tj or .com.tj' },
  kind_locked: { ru: 'Тип тарифа менять нельзя', tg: 'Навъи тарифро иваз кардан мумкин нест', en: 'The plan type cannot be changed' },
};
