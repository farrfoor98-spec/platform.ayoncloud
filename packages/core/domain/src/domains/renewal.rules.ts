/**
 * Напоминания и автопродление доменов (spec domains → Auto-renewal from balance, Renewal reminders; design, решение 9).
 */
/** Напоминания за 30, 14 и 3 дня до окончания — каждое один раз за срок. */
export const DOMAIN_REMINDER_DAYS = [30, 14, 3] as const;
/** Автопродление с баланса — за 14 дней до окончания. */
export const DOMAIN_AUTO_RENEW_DAYS = 14;
/** Продление — на 1 год. */
export const DOMAIN_RENEW_YEARS = 1;

/**
 * Какое напоминание отправить сейчас: последний наступивший порог (наименьший из тех, до которых уже дошли),
 * если по нему ещё не напоминали. До окончания 20 дней → 30; 14 → 14; 2 → 3. Истёкшему домену — ничего.
 */
export function reminderToSend(daysLeft: number, remindedAtDays: number | null): number | null {
  if (daysLeft <= 0) return null;
  const reached = DOMAIN_REMINDER_DAYS.filter((t) => daysLeft <= t);
  if (!reached.length) return null;
  const t = Math.min(...reached);
  return remindedAtDays === null || t < remindedAtDays ? t : null;
}

/** Пора ли автопродлевать: до окончания от 1 до 14 дней. */
export const isAutoRenewDue = (daysLeft: number) => daysLeft > 0 && daysLeft <= DOMAIN_AUTO_RENEW_DAYS;

/** Новая дата окончания по умолчанию для формы сотрудника: +1 год к текущей (или к сегодняшней, если домен ещё не зарегистрирован). */
export function nextExpiryGuess(current: Date | null, now: Date): Date {
  const base = current && current.getTime() > now.getTime() ? current : now;
  const d = new Date(base);
  d.setUTCFullYear(d.getUTCFullYear() + DOMAIN_RENEW_YEARS);
  return d;
}

/** Дата окончания от сотрудника должна быть позже текущей (spec service-provisioning → Completing a domain task). */
export function isValidNewExpiry(next: Date, current: Date | null, now: Date): boolean {
  if (Number.isNaN(next.getTime())) return false;
  return next.getTime() > (current ?? now).getTime();
}
