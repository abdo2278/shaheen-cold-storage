/**
 * The users screen's vocabulary: the panel's modes, one list row, and the two
 * readers of an account's state.
 */
import type { UserActivity, UserRow, Role } from '../api'
import { formatDateTime } from '../ui'

export type Mode = 'matrix' | 'detail' | 'create' | 'edit'
export type Row = { row: UserRow; activity: UserActivity | null }

/**
 * آخر نشاط: when the account was last active, which the server writes on login
 * and on every token refresh. Falls back to the audit log's last sign-in for a
 * row the backfill could not reach, so an account that has signed in never
 * reads "لم يدخل بعد".
 */
export function seenAt(activity: UserActivity | null | undefined): string | null {
  return activity?.lastSeenAt ?? activity?.lastLoginAt ?? null
}

/**
 * A lock that has not expired yet, as the time it ends. The column is on the row
 * because the admin looking at a person's account is exactly who needs to know
 * the account is shut, and until when, without opening the audit log.
 */
export function lockedUntilLabel(iso: string | null): string | null {
  if (iso === null || iso === '') return null
  const until = Date.parse(iso)
  if (Number.isNaN(until) || until <= Date.now()) return null
  return formatDateTime(iso)
}

export const ROLES: Role[] = ['admin', 'storekeeper', 'viewer']
/** How many accounts one page of the list holds. */
export const USERS_PAGE = 30
