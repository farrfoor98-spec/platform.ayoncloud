/** Время Душанбе (UTC+5, без перехода на летнее время) — для писем и сообщений, которые формирует сервер. */
const TJ_OFFSET_MS = 5 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');
const tj = (d: Date) => new Date(d.getTime() + TJ_OFFSET_MS);

/** 13.12.2026 */
export function formatTjDate(d: Date): string {
  const t = tj(d);
  return `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)}.${t.getUTCFullYear()}`;
}

/** 16:09 — если тот же день по Душанбе, что и now; иначе 13.12 16:09. */
export function formatTjDeadline(d: Date, now: Date = new Date()): string {
  const t = tj(d);
  const time = `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
  return formatTjDate(d) === formatTjDate(now) ? time : `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)} ${time}`;
}
