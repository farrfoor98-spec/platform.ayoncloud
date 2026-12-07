import type { Role, SessionKind } from '@ayon/types';

/** Действующая сессия с ролью пользователя — то, что видит guard API. */
export interface SessionInfo { id: string; userId: string; kind: SessionKind; role: Role; remember: boolean; expiresAt: Date }
