/**
 * Authentication rules (plan sections 6.4 and 6.5, table 32).
 *
 * The four things that live here and nowhere else:
 *   - lockout: 5 failed attempts in 15 minutes locks the account for 15 minutes;
 *   - the forced password change on a first login;
 *   - refresh rotation, with reuse of an old token revoking the whole family;
 *   - the token epoch, which is how a password change or a deactivation takes
 *     effect on access tokens that were already handed out.
 *
 * Every one of those writes an audit row in the same transaction as the change.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { env } from '../../config/env.js'
import { query, queryOne, withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { capabilitiesFor, type Capability, type Role } from '../../lib/capabilities.js'
import { cartonThreshold } from '../submissions/service.js'
import { errors } from '../../lib/errors.js'
import { checkPasswordRules, hashPassword, verifyPassword } from '../../lib/passwords.js'
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../../lib/tokens.js'
import * as repo from './repository.js'
import type { Tx } from '../../db/pool.js'
import type { AuthContext } from '../../types/fastify.js'

/** Plan section 6.4: five failures in fifteen minutes, locked for fifteen. */
const MAX_FAILED_ATTEMPTS = 5
const ATTEMPT_WINDOW_MINUTES = 15
const LOCK_MINUTES = 15

export type RequestContext = {
  requestId: string
  deviceId: string | null
  /** The client's User-Agent header, kept so the session list can label it. */
  userAgent: string | null
}

export type PublicUser = {
  id: string
  username: string
  fullName: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
}

export type IssuedSession = {
  accessToken: string
  expiresIn: number
  refreshToken: string
  refreshExpiresAt: Date
}

/** Internal: the id of the row just inserted, needed to link the rotation. */
type IssuedSessionWithId = IssuedSession & { refreshTokenId: string }

export type LoginResult = IssuedSession & {
  user: PublicUser
  mustChangePassword: boolean
}

function toPublicUser(user: repo.UserRow): PublicUser {
  // Written out field by field on purpose: password_hash must never travel to a
  // client by accident, and a `{...user}` spread is how that happens.
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    isActive: user.is_active,
    mustChangePassword: user.must_change_password,
  }
}

/**
 * A hash to compare against when the username does not exist, so a login attempt
 * for an unknown user takes about as long as one for a known user. Without it the
 * response time tells an attacker which usernames are real.
 */
let dummyHashPromise: Promise<string> | null = null
function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString('hex'))
  return dummyHashPromise
}

async function warehouseIdsOf(userId: string): Promise<string[]> {
  const rows = await query<{ warehouse_id: string }>(
    'SELECT warehouse_id FROM user_warehouses WHERE user_id = $1 ORDER BY warehouse_id',
    [userId],
  )
  return rows.map((row) => row.warehouse_id)
}

/**
 * Issues an access token and a brand new refresh token family (login) or a new
 * token inside an existing family (rotation). The caller owns the transaction so
 * the audit row and the token commit together.
 */
async function issueSession(
  tx: Tx,
  user: repo.UserRow,
  input: { familyId?: string; deviceId: string | null; userAgent: string | null },
): Promise<IssuedSessionWithId> {
  const warehouseIds = await warehouseIdsOf(user.id)
  const familyId = input.familyId ?? randomUUID()

  const accessToken = await signAccessToken({
    sub: user.id,
    role: user.role,
    epoch: user.token_epoch,
    wids: warehouseIds,
    sid: familyId,
  })

  const { token, hash } = generateRefreshToken()
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)

  // The insert returns its own id: re-reading by hash here would look at the
  // table through the pool, outside this transaction, and not see the row yet.
  const inserted = await repo.insertRefreshToken(tx, {
    userId: user.id,
    familyId,
    tokenHash: hash,
    expiresAt,
    deviceId: input.deviceId,
    userAgent: input.userAgent,
  })

  await repo.touchLastSeen(tx, user.id)

  return {
    accessToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken: token,
    refreshExpiresAt: expiresAt,
    refreshTokenId: inserted.id,
  }
}

export async function login(
  input: { username: string; password: string },
  context: RequestContext,
): Promise<LoginResult> {
  const username = input.username.trim().toLowerCase()
  const user = await repo.findUserByUsername(username)

  if (user === undefined) {
    await verifyPassword(await dummyHash(), input.password)
    throw errors.invalidCredentials()
  }

  if (user.locked_until !== null && user.locked_until.getTime() > Date.now()) {
    throw errors.accountLocked(user.locked_until, user.failed_attempts)
  }

  const passwordMatches = await verifyPassword(user.password_hash, input.password)

  if (!passwordMatches) {
    const lock = await recordFailedLogin(user, context)
    if (lock !== null) {
      throw errors.accountLocked(lock.lockedUntil, lock.attempts)
    }
    throw errors.invalidCredentials()
  }

  // A deactivated account is refused, but only after the password checked out:
  // answering "inactive" to a wrong password would confirm the account exists.
  if (!user.is_active) {
    throw errors.unauthenticated('This account is not active')
  }

  const issued = await withTransaction(async (tx) => {
    await repo.recordSuccessfulLogin(tx, user.id)
    const session = await issueSession(tx, user, {
      deviceId: context.deviceId,
      userAgent: context.userAgent,
    })

    await appendAudit(tx, {
      actorUserId: user.id,
      roleAtTime: user.role,
      action: 'auth.login_succeeded',
      entity: 'user',
      entityId: user.id,
      requestId: context.requestId,
      deviceId: context.deviceId,
    })

    return session
  })

  const { refreshTokenId: _sessionRowId, ...session } = issued

  return {
    ...session,
    user: toPublicUser(user),
    mustChangePassword: user.must_change_password,
  }
}

/**
 * Counts the failure, decides whether this attempt is the one that locks the
 * account, and writes the audit row. The 15-minute window is measured from the
 * previous failure recorded in the audit log, so the counter and the window
 * cannot drift apart.
 */
type FailedLogin = { lockedUntil: Date; attempts: number }

async function recordFailedLogin(user: repo.UserRow, context: RequestContext): Promise<FailedLogin | null> {
  const lastFailure = await repo.lastFailedLoginAt(user.id)
  const windowStart = Date.now() - ATTEMPT_WINDOW_MINUTES * 60 * 1000
  const insideWindow = lastFailure !== null && lastFailure.getTime() >= windowStart

  const attempts = (insideWindow ? user.failed_attempts : 0) + 1
  const lockedUntil =
    attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000) : null

  await withTransaction(async (tx) => {
    await repo.recordFailedAttempt(tx, user.id, attempts, lockedUntil)

    await appendAudit(tx, {
      actorUserId: user.id,
      roleAtTime: user.role,
      action: 'auth.login_failed',
      entity: 'user',
      entityId: user.id,
      after: { attempts, lockedUntil: lockedUntil?.toISOString() ?? null },
      requestId: context.requestId,
      deviceId: context.deviceId,
    })
  })

  return lockedUntil === null ? null : { lockedUntil, attempts }
}

export async function refresh(
  presentedToken: string | undefined,
  context: RequestContext,
): Promise<IssuedSession> {
  if (!presentedToken) {
    throw errors.refreshExpired()
  }

  const tokenHash = hashRefreshToken(presentedToken)
  const tokenRow = await repo.findRefreshTokenByHash(tokenHash)

  if (tokenRow === undefined) {
    throw errors.refreshExpired()
  }

  if (tokenRow.revoked_at !== null) {
    // A token that was already replaced is a replay: someone presented a copy
    // after the real client had rotated it. That ends the whole family.
    if (tokenRow.replaced_by !== null) {
      await revokeFamilyForReuse(tokenRow.family_id, tokenRow.user_id, context)
      throw errors.tokenReuse()
    }

    // Revoked without being replaced: a logout, a password change, a
    // deactivation or an admin action. Nothing sinister, the session is just
    // over, so the client logs in again.
    throw errors.refreshExpired()
  }

  if (tokenRow.expires_at.getTime() <= Date.now()) {
    throw errors.refreshExpired()
  }

  const user = await repo.findUserById(tokenRow.user_id)
  if (user === undefined || !user.is_active) {
    throw errors.refreshExpired()
  }

  const issued = await withTransaction(async (tx) => {
    // Lock the token row and re-read it: two phones refreshing at the same
    // instant must not both get a new token out of the same one.
    const locked = await repo.lockRefreshToken(tx, tokenRow.id)
    if (locked === undefined || locked.revoked_at !== null) {
      // Two phones refreshed at the same moment: the loser is treated exactly
      // like a replay, because that is what it looks like.
      if (locked !== undefined && locked.replaced_by !== null) throw errors.tokenReuse()
      throw errors.refreshExpired()
    }

    const session = await issueSession(tx, user, {
      familyId: tokenRow.family_id,
      deviceId: context.deviceId,
      userAgent: context.userAgent,
    })

    await repo.markRefreshTokenRotated(tx, tokenRow.id, session.refreshTokenId)

    // No audit row for a routine rotation: the refresh_tokens table already
    // records it (issued_at, revoked_at, replaced_by), and a row every 15
    // minutes per phone would bury the events the admin actually reads.
    return session
  })

  const { refreshTokenId: _sessionRowId, ...session } = issued
  return session
}

async function revokeFamilyForReuse(
  familyId: string,
  userId: string,
  context: RequestContext,
): Promise<void> {
  const user = await repo.findUserById(userId)

  await withTransaction(async (tx) => {
    await repo.revokeTokenFamily(tx, familyId)

    if (user !== undefined) {
      await appendAudit(tx, {
        actorUserId: user.id,
        roleAtTime: user.role,
        action: 'auth.refresh_reuse_detected',
        entity: 'user',
        entityId: user.id,
        after: { familyId },
        requestId: context.requestId,
        deviceId: context.deviceId,
      })
    }
  })
}

/**
 * The account lock answers before the rate limit does (user, 09:35): a storekeeper
 * whose account is locked needs to see that, not "wait a few minutes" and then
 * keep trying. The login route calls this from a preHandler, which the route runs
 * before the limiter's own hook, so a locked account is refused with 423 and the
 * request never counts against the limit. An unknown username has no lock to
 * report, so nothing is said here and the limiter is the one that answers.
 */
export async function assertNotLocked(username: string): Promise<void> {
  const user = await repo.findUserByUsername(username)
  if (user?.locked_until != null && user.locked_until.getTime() > Date.now()) {
    // Same details as the login path: this hook is the one a locked account
    // actually meets, so the count has to be here or the screen has no why.
    throw errors.accountLocked(user.locked_until, user.failed_attempts)
  }
}

export async function logout(presentedToken: string | undefined, context: RequestContext): Promise<void> {
  if (!presentedToken) return

  const tokenRow = await repo.findRefreshTokenByHash(hashRefreshToken(presentedToken))
  if (tokenRow === undefined) return

  await withTransaction(async (tx) => {
    await repo.revokeTokenFamily(tx, tokenRow.family_id)
    // The refresh token is not the only way in: the access token from the same
    // session would keep working for up to fifteen minutes, so the epoch goes up
    // and that token dies at its next request.
    await repo.bumpTokenEpoch(tx, tokenRow.user_id)

    await appendAudit(tx, {
      actorUserId: tokenRow.user_id,
      roleAtTime: (await repo.findUserById(tokenRow.user_id))?.role ?? 'storekeeper',
      action: 'auth.logged_out',
      entity: 'user',
      entityId: tokenRow.user_id,
      requestId: context.requestId,
      deviceId: context.deviceId,
    })
  })
}

export async function logoutAll(userId: string, context: RequestContext): Promise<void> {
  const user = await repo.findUserById(userId)
  if (user === undefined) throw errors.unauthenticated()

  await withTransaction(async (tx) => {
    const revoked = await repo.revokeAllRefreshTokens(tx, userId)
    // Same reason as a single logout: ending the refresh tokens alone would
    // leave an access token alive for its remaining minutes.
    await repo.bumpTokenEpoch(tx, userId)

    await appendAudit(tx, {
      actorUserId: userId,
      roleAtTime: user.role,
      action: 'auth.logged_out_all',
      entity: 'user',
      entityId: userId,
      after: { revokedSessions: revoked },
      requestId: context.requestId,
      deviceId: context.deviceId,
    })
  })
}

export type SessionView = {
  /** The token family: the session's identity for as long as it lasts. */
  id: string
  deviceId: string | null
  userAgent: string | null
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  /** The session this request is coming from, so the screen can say "this one". */
  current: boolean
}

/**
 * Where this account is signed in right now. One row per token family, which is
 * what a session is: login starts one, rotation stays inside it, logout or a
 * revoke ends it.
 */
export async function listSessions(auth: AuthContext): Promise<SessionView[]> {
  const rows = await repo.listLiveSessions(auth.userId)
  return rows.map((row) => ({
    id: row.family_id,
    deviceId: row.device_id,
    userAgent: row.user_agent,
    createdAt: row.first_issued_at.toISOString(),
    lastUsedAt: row.last_issued_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    current: auth.sessionId !== null && row.family_id === auth.sessionId,
  }))
}

/**
 * Ends one of this account's own sessions. The access token already handed out
 * for it keeps working until it expires (15 minutes), because the epoch belongs
 * to the whole account: bumping it would sign the person out of the very screen
 * they pressed the button on. What the revoke does stop is the next refresh,
 * which is what makes the session end for good.
 */
export async function revokeSession(
  auth: AuthContext,
  familyId: string,
  context: RequestContext,
): Promise<{ revoked: boolean; current: boolean }> {
  const user = await repo.findUserById(auth.userId)
  if (user === undefined) throw errors.unauthenticated()

  return withTransaction(async (tx) => {
    const revoked = await repo.revokeSessionFamily(tx, auth.userId, familyId)
    if (revoked === 0 && !(await repo.familyBelongsToUser(tx, auth.userId, familyId))) {
      // Not this user's session, or never existed. The two answers are the same
      // one on purpose: a family id is not something to probe with.
      throw errors.notFound('Session')
    }

    if (revoked > 0) {
      await appendAudit(tx, {
        actorUserId: auth.userId,
        roleAtTime: user.role,
        action: 'auth.session_revoked',
        entity: 'user',
        entityId: auth.userId,
        after: { familyId, tokensRevoked: revoked },
        requestId: context.requestId,
        deviceId: context.deviceId,
      })
    }

    return { revoked: revoked > 0, current: auth.sessionId === familyId }
  })
}

/**
 * Changing your own password, forced (plan section 6.4) or by choice.
 *
 * The current password is checked here, on the server, with the same hash
 * comparison as sign-in. On success the hash is replaced, must_change_password
 * clears, the epoch is bumped and every refresh token is revoked (plan table 32),
 * so every OTHER session of this user ends: their access tokens carry the old
 * epoch and their refresh tokens are dead. The session that made the change gets
 * a fresh one in the same transaction and stays signed in, so the person who just
 * secured their account is not thrown out of the screen they are standing at.
 */
export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
  context: RequestContext,
): Promise<IssuedSession> {
  const user = await repo.findUserById(userId)
  if (user === undefined || !user.is_active) throw errors.unauthenticated()

  const currentMatches = await verifyPassword(user.password_hash, input.currentPassword)
  if (!currentMatches) throw errors.invalidCredentials()

  checkPasswordRules(input.newPassword, user.username)

  if (await verifyPassword(user.password_hash, input.newPassword)) {
    throw errors.weakPassword(['not the same as the current password'])
  }

  const newHash = await hashPassword(input.newPassword)

  return withTransaction(async (tx) => {
    await tx.query(
      `UPDATE users
          SET password_hash = $2,
              must_change_password = false,
              token_epoch = token_epoch + 1,
              failed_attempts = 0,
              locked_until = NULL
        WHERE id = $1`,
      [userId, newHash],
    )
    await repo.revokeAllRefreshTokens(tx, userId)

    await appendAudit(tx, {
      actorUserId: userId,
      roleAtTime: user.role,
      action: 'auth.password_changed',
      entity: 'user',
      entityId: userId,
      before: { mustChangePassword: user.must_change_password },
      after: { mustChangePassword: false, otherSessionsEnded: true },
      requestId: context.requestId,
      deviceId: context.deviceId,
    })

    // The caller's own new session, signed with the epoch the update just set.
    return issueSession(
      tx,
      { ...user, token_epoch: user.token_epoch + 1, must_change_password: false },
      { deviceId: context.deviceId, userAgent: context.userAgent },
    )
  })
}

/**
 * Asks whether this is really the signed-in user at the keyboard, for the idle
 * lock. It creates no session and changes nothing: it only compares the password.
 */
export async function confirmPassword(userId: string, password: string): Promise<void> {
  const user = await repo.findUserById(userId)
  if (user === undefined || !user.is_active) throw errors.unauthenticated()
  if (!(await verifyPassword(user.password_hash, password))) throw errors.invalidCredentials()
}

async function idleLockMinutes(): Promise<number> {
  const row = await queryOne<{ value: number }>(
    `SELECT value_json AS "value" FROM settings WHERE key = 'session.idleLockMinutes'`,
  )
  return Number(row?.value ?? 30)
}

export type MeResult = {
  user: PublicUser
  role: Role
  warehouses: Array<{ id: string; code: string; nameAr: string }>
  capabilities: Capability[]
  /** Above this many cartons a dispatch waits for approval instead of posting. */
  cartonThreshold: number
  /** Minutes without a touch before the screen locks; 0 means never. */
  idleLockMinutes: number
}

export async function me(userId: string): Promise<MeResult> {
  const user = await repo.findUserById(userId)
  if (user === undefined) throw errors.unauthenticated()

  return {
    user: toPublicUser(user),
    role: user.role,
    warehouses: await repo.listWarehousesForUser(user.id, user.role),
    capabilities: capabilitiesFor(user.role),
    cartonThreshold: await cartonThreshold(),
    idleLockMinutes: await idleLockMinutes(),
  }
}
