/** Типизированные ошибки, которые пересекают границы слоёв. Без знаний о хостинге. */
export class AppError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 400, public readonly details?: unknown) {
    super(message);
    this.name = new.target.name;
  }
}
export class NotFoundError extends AppError {
  constructor(what: string) { super('not_found', `${what} not found`, 404); }
}
export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) { super('conflict', message, 409, details); }
}
export class InvalidTransitionError extends AppError {
  constructor(entity: string, from: string, to: string) { super('invalid_transition', `${entity} cannot go from ${from} to ${to}`, 409, { from, to }); }
}
