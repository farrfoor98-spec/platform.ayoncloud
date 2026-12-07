import { AppError } from '@ayon/lib-errors';

// ---- Пароли

export const PASSWORD_MIN_LENGTH = 12;

export function assertPasswordStrong(password: string): void {
  if ([...password].length < PASSWORD_MIN_LENGTH) throw new AppError('password_too_short', 'password too short', 400, { field: 'password' });
}
