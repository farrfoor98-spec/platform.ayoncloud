/** Деньги — целые дирамы. Скидка за срок округляется вверх до дирама, в пользу клиента. */
export interface PriceInput { monthly: number; months: number; discountPercent: number; addonsMonthly: number[] }
export function quote(p: PriceInput): { full: number; discount: number; total: number } {
  if (!Number.isInteger(p.monthly) || p.addonsMonthly.some((a) => !Number.isInteger(a))) throw new Error('Prices must be integer dirams');
  const perMonth = p.monthly + p.addonsMonthly.reduce((s, a) => s + a, 0);
  const full = perMonth * p.months;
  const discount = Math.ceil((full * p.discountPercent) / 100);
  return { full, discount, total: full - discount };
}
