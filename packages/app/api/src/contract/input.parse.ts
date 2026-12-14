/** Разбор входа по схеме маршрута. Ошибка формы — validation_failed с полями: код из схемы или field_required. */
import type { ZodTypeAny, z } from 'zod';
import { AppError } from '@ayon/lib-errors';

/** Код ошибки поля, заданный в схеме (`.max(60, { message: 'launch_note_too_long' })`); обычные тексты zod — не коды. */
const FIELD_CODE = /^[a-z][a-z0-9_]*$/;

export function parseInput<T extends ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] = FIELD_CODE.test(i.message) ? i.message : 'field_required';
  throw new AppError('validation_failed', 'invalid request', 400, { fields });
}
