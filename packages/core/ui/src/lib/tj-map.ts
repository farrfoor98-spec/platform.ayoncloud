/**
 * Схематичная точечная карта Таджикистана. Чистые функции — одинаковый результат на сервере и в браузере.
 * Контур упрощён (≈55 точек): это схема, а не картография.
 */
const BORDER: ReadonlyArray<readonly [number, number]> = [[67.78,37.19],[68.05,36.98],[68.4,37.1],[68.9,37.3],[69.3,37.12],[69.55,37.55],[69.9,37.6],[70.2,37.9],[70.6,38.35],[70.95,38.45],[71.35,38.25],[71.5,37.92],[71.45,37.55],[71.5,37.2],[71.45,36.85],[71.6,36.72],[72.2,36.75],[72.8,36.86],[73.5,36.95],[74.2,37.1],[74.9,37.24],[75.15,37.4],[74.9,37.75],[74.85,38.1],[74.95,38.45],[74.5,38.85],[73.85,39.45],[73.3,39.42],[72.6,39.35],[72.1,39.25],[71.6,39.48],[71.1,39.55],[70.5,39.6],[70.0,39.65],[69.95,39.85],[70.4,40.0],[70.9,40.1],[71.0,40.3],[70.65,40.45],[70.85,40.75],[70.4,41.05],[70.0,40.9],[69.6,40.65],[69.35,40.2],[68.9,40.15],[68.55,39.95],[68.4,39.6],[68.0,39.55],[67.5,39.55],[67.4,39.25],[67.75,39.0],[68.1,38.85],[68.2,38.5],[68.05,38.2],[67.85,37.8]];
const BOX = { west: 67.2, east: 75.35, south: 36.55, north: 41.2 } as const;
/** Ширина/высота с поправкой на широту (cos 38.5° ≈ 0.78). */
export const MAP_ASPECT = ((BOX.east - BOX.west) * 0.78) / (BOX.north - BOX.south);

function inside(lon: number, lat: number): boolean {
  let c = false;
  for (let i = 0, j = BORDER.length - 1; i < BORDER.length; j = i++) {
    const [xi, yi] = BORDER[i]!; const [xj, yj] = BORDER[j]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function project(lon: number, lat: number, width: number) {
  const height = width / MAP_ASPECT;
  return { x: ((lon - BOX.west) / (BOX.east - BOX.west)) * width, y: ((BOX.north - lat) / (BOX.north - BOX.south)) * height };
}

/** Точки сетки внутри границы. step — шаг по широте в градусах. */
export function mapDots(width: number, step = 0.12): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const lonStep = step / 0.78;
  for (let lat = BOX.north; lat >= BOX.south; lat -= step)
    for (let lon = BOX.west; lon <= BOX.east; lon += lonStep)
      if (inside(lon, lat)) out.push(project(lon, lat, width));
  return out;
}
