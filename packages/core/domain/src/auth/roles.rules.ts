import type { Role, SessionKind, StaffRole } from '@ayon/types';

// ---- Роли

export const STAFF_ROLES: readonly StaffRole[] = ['engineer', 'accountant', 'moderator', 'admin'];

export function isStaffRole(role: Role): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Может ли сессия вида kind с ролью role пройти на маршрут, требующий allowed. */
export function canAccess(kind: SessionKind, role: Role, need: { client?: boolean; staff?: readonly StaffRole[] }): boolean {
  if (need.client) return kind === 'client' && role === 'client';
  if (need.staff) return kind === 'staff' && isStaffRole(role) && need.staff.includes(role);
  return false;
}
