/**
 * SQL for accounts and sessions. Nothing above this file writes SQL (plan
 * section 3.3), and nothing here knows what HTTP is.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'
import type { Role } from '../../lib/capabilities.js'

export type UserRow = {
  id: string
  username: string
  full_name: string
  role: Role
  password_hash: string
  must_change_password: boolean
  is_active: boolean
  deactivated_at: Date | null
  failed_attempts: number
  locked_until: Date | null
  token_epoch: number
  created_at: Date
}

export type RefreshTokenRow = {
  id: string
  user_id: string
  family_id: string
  expires_at: Date
  revoked_at: Date | null
  replaced_by: string | null
  device_id: string | null
}

export async function findUserByUsername(username: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>('SELECT * FROM users WHERE username = $1', [username])
}

export async function findUserById(userId: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>('SELECT * FROM users WHERE id = $1', [userId])
}

/**
 * When did this account last fail a login? The lockout window (5 failures in 15
 * minutes, plan section 6.4) is measured from the audit log rather than from a
 * second counter column, so there is one record of the attempt, not two that can
 * disagree.
 */
export async function lastFailedLoginAt(userId: string): Promise<Date | null> {
  const row = await queryOne<{ occurred_at: Date | null }>(
    `SELECT max(occurred_at) AS occurred_at
       FROM audit_log
      WHERE actor_user_id = $1 AND action = 'auth.login_failed'`,
    [userId],
  )
  return row?.occurred_at ?? null
}

export async function recordFailedAttempt(
  tx: Tx,
  userId: string,
  attempts: number,
  lockedUntil: Date | null,
): Promise<void> {
  await tx.query('UPDATE users SET failed_attempts = $2, locked_until = $3 WHERE id = $1', [
    userId,
    attempts,
    lockedUntil,
  ])
}

export async function recordSuccessfulLogin(tx: Tx, userId: string): Promise<void> {
  await tx.query(
    'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1',
    [userId],
  )
}

export async function insertRefreshToken(
  tx: Tx,
  input: {
    userId: string
    familyId: string
    tokenHash: Buffer
    expiresAt: Date
    deviceId: string | null
    userAgent: string | null
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, device_id, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [input.userId, input.familyId, input.tokenHash, input.expiresAt, input.deviceId, input.userAgent],
  )
  return result.rows[0]!
}

export type LiveSessionRow = {
  family_id: string
  first_issued_at: Date
  last_issued_at: Date
  expires_at: Date
  device_id: string | null
  user_agent: string | null
}

/**
 * One row per signed-in session: the token family, when it started, when it was
 * last used, and what the client said it was. Revoked and expired families are
 * left out, because a session list that shows dead sessions is a list nobody
 * trusts.
 */
export async function listLiveSessions(userId: string): Promise<LiveSessionRow[]> {
  return query<LiveSessionRow>(
    `SELECT family_id,
            min(issued_at) AS first_issued_at,
            max(issued_at) AS last_issued_at,
            max(expires_at) AS expires_at,
            (array_agg(device_id ORDER BY issued_at DESC))[1] AS device_id,
            (array_agg(user_agent ORDER BY issued_at DESC))[1] AS user_agent
       FROM refresh_tokens
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
      GROUP BY family_id
      ORDER BY max(issued_at) DESC
      LIMIT 20`,
    [userId],
  )
}

/**
 * Ends one session: every live token in the family. Returns the count, so the
 * caller can tell "revoked it" from "there was nothing live to revoke".
 */
export async function revokeSessionFamily(tx: Tx, userId: string, familyId: string): Promise<number> {
  const result = await tx.query(
    `UPDATE refresh_tokens
        SET revoked_at = now()
      WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL`,
    [userId, familyId],
  )
  return result.rowCount ?? 0
}

/** Whether this family ever belonged to this user, live or not. */
export async function familyBelongsToUser(tx: Tx, userId: string, familyId: string): Promise<boolean> {
  const result = await tx.query(
    'SELECT 1 FROM refresh_tokens WHERE user_id = $1 AND family_id = $2 LIMIT 1',
    [userId, familyId],
  )
  return (result.rowCount ?? 0) > 0
}

/**
 * Records that the account is active now. Written on login and on every token
 * refresh, inside the same transaction as the new token, so "last active" never
 * points at a session that was never issued. One UPDATE on a table the app
 * already writes, and deliberately no audit row: a routine refresh is not an
 * event the owner needs in the log.
 */
export async function touchLastSeen(tx: Tx, userId: string): Promise<void> {
  await tx.query('UPDATE users SET last_seen_at = now() WHERE id = $1', [userId])
}

export async function findRefreshTokenByHash(hash: Buffer): Promise<RefreshTokenRow | undefined> {
  return queryOne<RefreshTokenRow>('SELECT * FROM refresh_tokens WHERE token_hash = $1', [hash])
}

/**
 * Re-reads a token row inside a transaction, holding a row lock. Two phones
 * refreshing with the same token at the same moment queue here; the second one
 * finds revoked_at set and is treated as reuse.
 */
export async function lockRefreshToken(tx: Tx, tokenId: string): Promise<RefreshTokenRow | undefined> {
  const result = await tx.query<RefreshTokenRow>(
    'SELECT * FROM refresh_tokens WHERE id = $1 FOR UPDATE',
    [tokenId],
  )
  return result.rows[0]
}

/**
 * The chambers this user can see. A storekeeper gets the chambers assigned to
 * them; an admin or a viewer is not scoped (plan section 6.3), so they get every
 * active chamber.
 */
export async function listWarehousesForUser(
  userId: string,
  role: Role,
): Promise<Array<{ id: string; code: string; nameAr: string }>> {
  if (role === 'storekeeper') {
    return query(
      `SELECT w.id, w.code, w.name_ar AS "nameAr"
         FROM warehouses w
         JOIN user_warehouses uw ON uw.warehouse_id = w.id
        WHERE uw.user_id = $1 AND w.is_active
        ORDER BY w.sort_order, w.code`,
      [userId],
    )
  }

  return query(
    `SELECT id, code, name_ar AS "nameAr"
       FROM warehouses
      WHERE is_active
      ORDER BY sort_order, code`,
  )
}

export async function markRefreshTokenRotated(
  tx: Tx,
  tokenId: string,
  replacedById: string,
): Promise<void> {
  await tx.query('UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1', [
    tokenId,
    replacedById,
  ])
}

/**
 * Revokes every live token in a family. This is what a reused token triggers
 * (plan table 32): a stolen token that is presented after the real one has
 * already been rotated ends the whole session for both parties.
 */
export async function revokeTokenFamily(tx: Tx, familyId: string): Promise<number> {
  const result = await tx.query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
    [familyId],
  )
  return result.rowCount ?? 0
}

/** Used by logout-all, password change, deactivation and role change. */
export async function revokeAllRefreshTokens(tx: Tx, userId: string): Promise<number> {
  const result = await tx.query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  )
  return result.rowCount ?? 0
}

/**
 * Ends the access tokens as well as the refresh tokens. The auth hook compares
 * the token's epoch with this column on every request, so bumping it makes every
 * access token already issued for this user fail its next request instead of
 * living out its remaining minutes.
 */
export async function bumpTokenEpoch(tx: Tx, userId: string): Promise<void> {
  await tx.query('UPDATE users SET token_epoch = token_epoch + 1 WHERE id = $1', [userId])
}

export async function countLiveSessions(userId: string): Promise<number> {
  const rows = await query<{ count: number }>(
    'SELECT count(*)::int AS count FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()',
    [userId],
  )
  return rows[0]?.count ?? 0
}
