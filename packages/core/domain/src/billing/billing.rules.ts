/**
 * Баланс закрывает счёт (change add-manual-billing, spec billing «Balance closes the invoice»).
 * Суммы — целые дирамы.
 */

/** Сколько клиенту осталось перевести по счёту с учётом баланса: max(сумма счёта − баланс, 0). */
export function amountDue(total: number, balance: number): number {
  return Math.max(total - Math.max(balance, 0), 0);
}

/** Хватает ли баланса, чтобы списать счёт целиком. */
export function canSettle(total: number, balance: number): boolean {
  return balance >= total;
}
