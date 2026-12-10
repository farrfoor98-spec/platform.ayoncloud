/** Выделенный сервер (change add-vps-ordering, артборд F-Dedicated): каталог — с сервера страницы, цена — только из quote. */
import { Suspense } from 'react';
import { loadCatalog } from '../../../_lib/catalog';
import { DedicatedOrder } from './dedicated-order';

export default async function DedicatedPage() {
  const catalog = await loadCatalog();
  return <Suspense><DedicatedOrder catalog={catalog} /></Suspense>;
}
