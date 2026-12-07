import type { MapRegion } from '@ayon/ui';

// TODO(change add-regions): брать из GET /v1/regions, когда маршрут появится в API.
export const REGIONS: MapRegion[] = [
  { id: 'dyu', name: 'Душанбе', lat: 38.56, lon: 68.78, status: 'live' },
  { id: 'khj', name: 'Худжанд', lat: 40.28, lon: 69.62, status: 'build' },
  { id: 'bkh', name: 'Бохтар', lat: 37.84, lon: 68.78, status: 'plan', labelSide: 'left' },
  { id: 'kul', name: 'Кулоб', lat: 37.91, lon: 69.78, status: 'plan' },
  { id: 'khr', name: 'Хорог (Памир)', lat: 37.49, lon: 71.55, status: 'plan' },
];
