import { z } from 'zod';

/** Проверка данных аккаунта модератором: на проверке, возвращён на исправление, проверен. */
export const AccountReviewStatus = z.enum(['pending', 'returned', 'approved']);
export type AccountReviewStatus = z.infer<typeof AccountReviewStatus>;
