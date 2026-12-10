/** Мастер «Новый VPS» (change add-vps-ordering, артборд F-NewVPS): каталог — с сервера страницы, цена — только из quote. */
import { Suspense } from 'react';
import { loadCatalog } from '../../../_lib/catalog';
import { VpsWizard } from './vps-wizard';

export default async function NewVpsPage() {
  const catalog = await loadCatalog();
  return <Suspense><VpsWizard catalog={catalog} /></Suspense>;
}
