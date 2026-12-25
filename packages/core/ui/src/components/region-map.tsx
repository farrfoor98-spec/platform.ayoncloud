import type { Locale, RegionStatus } from '@ayon/types';
import { regionStatusLabel } from '@ayon/dictionary';
import { mapDots, project, MAP_ASPECT } from '../lib/tj-map.js';
import { t } from '../lib/strings.js';
import { cn } from '../lib/cn.js';

/** note — заметка о запуске («Запуск весной 2027»); показывается только у «строится» и «планируется». */
export interface MapRegion { id: string; name: string; lat: number; lon: number; status: RegionStatus; note?: string | null; labelSide?: 'left' | 'right' }

/** Сторона подписи по id региона — раскладка картинки: у «Бохтара» слева, иначе наезжает на «Душанбе» и «Кулоб». */
const LABEL_SIDE: Record<string, MapRegion['labelSide']> = { bkh: 'left' };

const noteOf = (r: MapRegion) => (r.status === 'build' || r.status === 'plan') && r.note ? r.note : null;

const Rosette = ({ size }: { size: number }) => (
  <span aria-hidden className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: size, height: size, background: 'repeating-conic-gradient(var(--color-rosette) 0 22.5deg, var(--color-rosette-alt) 22.5deg 45deg)' }}>
    <span className="absolute rounded-full bg-surface" style={{ inset: size * 0.18 }} />
    <span className="absolute rounded-full bg-brand-fill" style={{ inset: size * 0.3 }} />
    <span className="absolute rounded-full bg-rosette-alt" style={{ inset: size * 0.41 }} />
  </span>
);

/**
 * Точечная карта Таджикистана с регионами. Серверный компонент: координаты и статусы — пропсами.
 * Работает — розетка сюзане, строится — пунктирный круг, планируется — серый круг, скрыт — не показан.
 * Заметка о запуске — второй строкой подписи и в списке для экранных чтецов.
 */
export function RegionMap({ regions, width = 360, locale = 'ru', legend = true, className }: { regions: MapRegion[]; width?: number; locale?: Locale; legend?: boolean; className?: string }) {
  const height = width / MAP_ASPECT;
  // Доли, а не пиксели: на узком экране карта сжимается вместе с точками.
  const at = (p: { x: number; y: number }) => ({ left: `${((p.x / width) * 100).toFixed(2)}%`, top: `${((p.y / height) * 100).toFixed(2)}%` });
  const visible = regions.filter((r) => r.status !== 'off');
  const dots = mapDots(width, width > 400 ? 0.1 : 0.12);
  const rosette = width > 400 ? 34 : 26;
  return (
    <figure className={cn('flex w-full min-w-0 flex-col items-center gap-3', className)}>
      <div aria-hidden className="relative w-full" style={{ maxWidth: width, aspectRatio: MAP_ASPECT }}>
        {dots.map((d, i) => <span key={i} className="absolute size-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-line-strong" style={at(d)} />)}
        {visible.map((r) => {
          const p = project(r.lon, r.lat, width);
          const left = (r.labelSide ?? LABEL_SIDE[r.id]) === 'left';
          return (
            <span key={r.id} className="absolute" style={at(p)}>
              {r.status === 'live' && <Rosette size={rosette} />}
              {r.status === 'build' && <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-brand bg-surface" />}
              {r.status === 'plan' && <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-faint bg-surface" />}
              <span className={cn('absolute flex -translate-y-1/2 flex-col whitespace-nowrap rounded-sm border border-line bg-surface px-1.5 py-0.5 text-xs font-semibold text-ink', left ? 'right-3 items-end' : 'left-3')}
                style={left ? undefined : { left: r.status === 'live' ? rosette / 2 + 4 : 12 }}>
                {r.name}
                {noteOf(r) && <span className="font-normal text-muted">{noteOf(r)}</span>}
              </span>
            </span>
          );
        })}
      </div>
      {legend && (
        <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-body">
          <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-full" style={{ background: 'repeating-conic-gradient(var(--color-rosette) 0 22.5deg, var(--color-rosette-alt) 22.5deg 45deg)' }} />{regionStatusLabel.live[locale]}</span>
          <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-full border-2 border-dashed border-brand" />{regionStatusLabel.build[locale]}</span>
          <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full border-2 border-faint" />{regionStatusLabel.plan[locale]}</span>
        </figcaption>
      )}
      <ul className="sr-only" aria-label={t('regionsOnMap', locale)}>
        {visible.map((r) => <li key={r.id}>{r.name}: {regionStatusLabel[r.status][locale]}{noteOf(r) ? `. ${noteOf(r)}` : ''}</li>)}
      </ul>
    </figure>
  );
}
