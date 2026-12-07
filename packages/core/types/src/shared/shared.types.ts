import { z } from 'zod';

export const Locale = z.enum(['ru', 'tg', 'en']);
export type Locale = z.infer<typeof Locale>;

// ---- Деньги: только целые дирамы (1 сомони = 100 дирамов). Никаких float.
export const Money = z.object({
  amount: z.number().int(),      // в дирамах
  currency: z.literal('TJS'),
});
export type Money = z.infer<typeof Money>;
