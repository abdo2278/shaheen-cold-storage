/**
 * SQL for accounts (plan section 7.5). No HTTP here, and no rules: this file
 * reads and writes rows, the service decides what is allowed.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'
import type { Role } from '../../lib/capabilities.js'

export type UserSummary = {
  id: string
  username: string
  fullName: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  lockedUntil: Date | null
  warehouses: Array<{ id: string; code: string; nameAr: string }>
}

/** The select that shapes a user for the API, used by list and by find-by-id. */
const USER_SUMMARY_SELECT = `
  SELECT u.id,
         u.username,
         u.full_name AS "fullName",
         u.role,
         u.is_active AS "isActive",
         u.must_change_password AS "mustChangePassword",
         u.locked_until AS "lockedUntil",
         COALESCE(
           json_agg(json_build_object('id', w.id, 'code', w.code, 'nameAr', w.name_ar)
                    ORDER BY w.sort_order, w.code)
           FILTER (WHERE w.id IS NOT NULL),
           '[]'
         ) AS warehouses
    FROM users u
    LEFT JOIN user_warehouses uw ON uw.user_id = u.id
    LEFT JOIN warehouses w ON w.id = uw.warehouse_id
`

export async function listUsers(input: {
  role?: Role
  active?: boolean
  search?: string
  limit: number
  cursor: { value: string | number | null; id: string } | null
  /** Rows to skip, when the screen asks by page instead of by cursor. */
  offset?: number
}): Promise<UserSummary[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.role !== undefined) {
    params.push(input.role)
    conditions.push(`u.role = $${params.length}`)
  }

  if (input.active !== undefined) {
    params.push(input.active)
    conditions.push(`u.is_active = $${params.length}`)
  }

  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    conditions.push(`(u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`)
  }

  if (input.cursor !== null) {
    // Keyset paging on (username, id): stable even while admins create users.
    params.push(input.cursor.value, input.cursor.id)
    conditions.push(`(u.username, u.id) > ($${params.length - 1}::text, $${params.length}::uuid)`)
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const offset = input.offset ?? 0
  params.push(input.offset === undefined ? input.limit + 1 : input.limit, offset)

  return query<UserSummary>(
    `${USER_SUMMARY_SELECT}
     ${where}
     GROUP BY u.id
     ORDER BY u.username ASC, u.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  )
}

/**
 * How many accounts the same filters match, for the page line on the screen.
 *
 * count(DISTINCT u.id), because the summary select joins the warehouses and one
 * account with three chambers would otherwise count three times.
 */
export async function countUsers(input: {
  role?: Role
  active?: boolean
  search?: string
}): Promise<number> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.role !== undefined) {
    params.push(input.role)
    conditions.push(`u.role = $${params.length}`)
  }
  if (input.active !== undefined) {
    params.push(input.active)
    conditions.push(`u.is_active = $${params.length}`)
  }
  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    conditions.push(`(u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`)
  }

  const rows = await query<{ total: number }>(
    `SELECT count(DISTINCT u.id)::int AS total FROM users u ${conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''}`,
    params,
  )
  return rows[0]?.total ?? 0
}

export async function findUserSummary(userId: string): Promise<UserSummary | undefined> {
  return queryOne<UserSummary>(`${USER_SUMMARY_SELECT} WHERE u.id = $1 GROUP BY u.id`, [userId])
}

export async function findIdByUsername(username: string): Promise<string | null> {
  const row = await queryOne<{ id: string }>('SELECT id FROM users WHERE username = $1', [username])
  return row?.id ?? null
}

export async function insertUser(
  tx: Tx,
  input: {
    username: string
    fullName: string
    role: Role
    passwordHash: string
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO users (username, full_name, role, password_hash, must_change_password)
     VALUES ($1, $2, $3, $4, true)
     RETURNING id`,
    [input.username, input.fullName, input.role, input.passwordHash],
  )
  return result.rows[0]!
}

export async function updateUserRow(
  tx: Tx,
  userId: string,
  patch: { fullName?: string; role?: Role; isActive?: boolean; deactivatedAt?: Date | null; bumpEpoch?: boolean },
): Promise<void> {
  const sets: string[] = []
  const params: unknown[] = [userId]

  if (patch.fullName !== undefined) {
    params.push(patch.fullName)
    sets.push(`full_name = $${params.length}`)
  }

  if (patch.role !== undefined) {
    params.push(patch.role)
    sets.push(`role = $${params.length}`)
  }

  if (patch.isActive !== undefined) {
    params.push(patch.isActive)
    sets.push(`is_active = $${params.length}`)

    params.push(patch.isActive ? null : (patch.deactivatedAt ?? new Date()))
    sets.push(`deactivated_at = $${params.length}`)
  }

  if (patch.bumpEpoch === true) {
    // Plan table 32: a role change or a deactivation invalidates access tokens
    // that are already in the wild.
    sets.push('token_epoch = token_epoch + 1')
  }

  if (sets.length === 0) return

  await tx.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, params)
}

export async function setPassword(
  tx: Tx,
  userId: string,
  passwordHash: string,
  options: { mustChange: boolean },
): Promise<void> {
  await tx.query(
    `UPDATE users
        SET password_hash = $2,
            must_change_password = $3,
            failed_attempts = 0,
            locked_until = NULL,
            token_epoch = token_epoch + 1
      WHERE id = $1`,
    [userId, passwordHash, options.mustChange],
  )
}

export async function replaceWarehouses(tx: Tx, userId: string, warehouseIds: string[]): Promise<void> {
  await tx.query('DELETE FROM user_warehouses WHERE user_id = $1', [userId])
  for (const warehouseId of warehouseIds) {
    await tx.query('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [
      userId,
      warehouseId,
    ])
  }
}

export async function countExistingWarehouses(warehouseIds: string[]): Promise<number> {
  if (warehouseIds.length === 0) return 0
  const rows = await query<{ count: number }>(
    'SELECT count(*)::int AS count FROM warehouses WHERE id = ANY($1::uuid[])',
    [warehouseIds],
  )
  return rows[0]?.count ?? 0
}

/**
 * How many active admins are left if this user stops being one. The answer to
 * "may I deactivate/demote this account" is this number being above zero (plan
 * section 7.2, LAST_ADMIN).
 */
export async function countOtherActiveAdmins(userId: string): Promise<number> {
  const rows = await query<{ count: number }>(
    `SELECT count(*)::int AS count
       FROM users
      WHERE role = 'admin' AND is_active AND id <> $1`,
    [userId],
  )
  return rows[0]?.count ?? 0
}

export async function activityOf(userId: string): Promise<{
  movements: number
  approvals: number
  lastSeenAt: Date | null
  lastLoginAt: Date | null
}> {
  // Counted from the audit log rather than from the ledger tables: the audit log
  // exists from Phase 1 and holds the same events, so the screen works before
  // the movements table does, and afterwards the two agree by construction.
  const rows = await query<{ movements: number; approvals: number; last_login_at: Date | null }>(
    `SELECT count(*) FILTER (WHERE action LIKE 'movement.%')::int AS movements,
            count(*) FILTER (WHERE action LIKE 'approval.%')::int AS approvals,
            max(occurred_at) FILTER (WHERE action = 'auth.login_succeeded') AS last_login_at
       FROM audit_log
      WHERE actor_user_id = $1`,
    [userId],
  )

  // The account's own last_seen_at, written on login and on every refresh. It
  // falls back to the audit log's last sign-in for a row the backfill could not
  // reach, so the screen never shows a blank for an account that has signed in.
  const seen = await query<{ last_seen_at: Date | null }>('SELECT last_seen_at FROM users WHERE id = $1', [userId])

  const row = rows[0]
  return {
    movements: row?.movements ?? 0,
    approvals: row?.approvals ?? 0,
    lastSeenAt: seen[0]?.last_seen_at ?? row?.last_login_at ?? null,
    lastLoginAt: row?.last_login_at ?? null,
  }
}
