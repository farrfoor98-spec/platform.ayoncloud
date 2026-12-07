/** Нарушение уникального индекса Postgres (23505) с именем constraint — для перевода в 409 с понятным кодом. */
export function isUniqueViolation(e: unknown, constraint: string): boolean {
  const err = e as { code?: string; constraint_name?: string; constraint?: string; cause?: { code?: string; constraint_name?: string } };
  const c = err.cause ?? err;
  return c.code === '23505' && (c.constraint_name ?? err.constraint) === constraint;
}
