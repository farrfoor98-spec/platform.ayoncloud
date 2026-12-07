import { z } from 'zod';

export const IdParams = z.object({ id: z.string().uuid() });

/** Тело ошибки API: { code, message, details? }; details.fields — коды ошибок по полям формы. */
export const ApiErrorBody = z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() });
