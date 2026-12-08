/**
 * Регионы для карты (change add-regions, spec regions). Только для сервера: корневой layout зовёт loadMapRegions(),
 * браузер API регионов не вызывает. Новый статус виден клиентам не позже чем через 60 с (revalidate).
 */
import type { MapRegion } from '@ayon/ui';

/** Ответ GET /v1/regions (RegionDto в @ayon/schema). */
type RegionDto = Pick<MapRegion, 'id' | 'name' | 'lat' | 'lon' | 'status'> & { launchNote: string | null };

/** Внутри контейнера staging API — по имени сервиса (API_INTERNAL_URL=http://api:4000), локально — адрес для браузера. */
const API_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** null — API недоступен: карта и карточка «Дата-центры» скрываются, страница работает. */
export async function loadMapRegions(): Promise<MapRegion[] | null> {
  try {
    const res = await fetch(`${API_URL}/v1/regions`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const list = (await res.json()) as RegionDto[];
    return list.map((r) => ({ id: r.id, name: r.name, lat: r.lat, lon: r.lon, status: r.status, note: r.launchNote }));
  } catch {
    return null;
  }
}
