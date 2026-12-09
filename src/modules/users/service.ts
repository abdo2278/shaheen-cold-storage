/**
 * User management rules (plan section 7.5 and 6.7).
 *
 * Three rules live here, and they are the reason this is a service and not a
 * controller:
 *
 *   - the last active admin cannot be deactivated or demoted (LAST_ADMIN);
 *   - only a storekeeper carries chamber assignments, because the other two
 *     roles are not scoped (section 6.3);
 *   - a role change or a deactivation bumps the token epoch, so a token handed
 *     out five minutes ago cannot keep the old role or keep a deactivated
 *     account working.
 *
 * Deactivation is never a delete: there is no DELETE route and no cascade in the
 * schema (section 5.12). The user's history keeps pointing at the same id.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import { checkPasswordRules, generateTemporaryPassword, hashPassword } from '../../lib/passwords.js'
import { buildPage, decodeCursor, readLimit, type Cursor } from '../../lib/pagination.js'
import type { Role } from '../../lib/capabilities.js'
import type { AuthContext } from '../../types/fastify.js'
import { revokeAllRefreshTokens } from '../auth/repository.js'
import * as repo from './repository.js'

export type CreateUserInput = {
  username: string
  fullName: string
  role: Role
  warehouseIds: string[]
  temporaryPassword?: string
}

export type UpdateUserInput = {
  fullName?: string
  role?: Role
  isActive?: boolean
  warehouseIds?: string[]
}

/**
 * A storekeeper without chambers can log in and see nothing, which looks like a
 * broken account. An admin or a viewer with chambers has assignments that the
 * RBAC check would ignore, which looks like a permission that does not work.
 * Both are refused here rather than stored and puzzled over later.
 */
async function assertWarehouseAssignment(role: Role, warehouseIds: string[]): Promise<void> {
  if (role !== 'storekeeper') {
    if (warehouseIds.length > 0) {
      throw errors.validationFailed([
        { path: 'warehouseIds', message: 'only a storekeeper is assigned to chambers' },
      ])
    }
    return
  }

  const found = await repo.countExistingWarehouses(warehouseIds)
  if (found !== warehouseIds.length) {
    throw errors.validationFailed([
      { path: 'warehouseIds', message: 'one or more chambers do not exist' },
    ])
  }
}

export async function list(input: {
  role?: Role
  active?: boolean
  search?: string
  limit?: string
  cursor?: string
  page?: string
}): Promise<{
  data: repo.UserSummary[]
  page: { nextCursor: string | null; hasMore: boolean; page?: number; limit?: number; total?: number }
}> {
  const limit = readLimit(input.limit)

  // A page number needs an offset and a count. The screen pages at 30 and shows
  // "صفحة 2 من 4 · 96 حسابًا", which is the number his filters match.
  if (input.page !== undefined) {
    const page = Number(input.page)
    if (!Number.isInteger(page) || page < 1) {
      throw errors.validationFailed([
        { path: 'page', message: 'page must be a whole number of at least 1' },
      ])
    }
    const rows = await repo.listUsers({
      role: input.role,
      active: input.active,
      search: input.search,
      limit,
      cursor: null,
      offset: (page - 1) * limit,
    })
    const total = await repo.countUsers({
      role: input.role,
      active: input.active,
      search: input.search,
    })
    return { data: rows, page: { nextCursor: null, hasMore: page * limit < total, page, limit, total } }
  }

  const cursor = decodeCursor(input.cursor)

  const rows = await repo.listUsers({
    role: input.role,
    active: input.active,
    search: input.search,
    limit,
    cursor,
  })

  return buildPage(rows, limit, (row): Cursor => ({ value: row.username, id: row.id }))
}

export async function get(userId: string): Promise<repo.UserSummary> {
  const user = await repo.findUserSummary(userId)
  if (user === undefined) throw errors.notFound('User')
  return user
}

export async function create(
  actor: AuthContext,
  input: CreateUserInput,
): Promise<{ user: repo.UserSummary; temporaryPassword?: string }> {
  const generated = input.temporaryPassword === undefined
  const password = input.temporaryPassword ?? generateTemporaryPassword()

  // Even an admin-chosen temporary password has to clear the same rules, so a
  // new account cannot start with "123456".
  checkPasswordRules(password, input.username)

  await assertWarehouseAssignment(input.role, input.warehouseIds)

  const existing = await repo.findIdByUsername(input.username)
  if (existing !== null) {
    throw errors.conflict('USERNAME_TAKEN', 'That username is already taken', {
      username: input.username,
    })
  }

  const passwordHash = await hashPassword(password)

  const createdId = await withTransaction(async (tx) => {
    const inserted = await repo.insertUser(tx, {
      username: input.username,
      fullName: input.fullName,
      role: input.role,
      passwordHash,
    })

    await repo.replaceWarehouses(tx, inserted.id, input.warehouseIds)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'user.created',
      entity: 'user',
      entityId: inserted.id,
      after: {
        username: input.username,
        fullName: input.fullName,
        role: input.role,
        warehouseIds: input.warehouseIds,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  const user = await get(createdId)

  // "shown once": the generated password is in this response and nowhere else.
  // Only the hash is stored, so nobody, including this API, can read it again.
  return generated ? { user, temporaryPassword: password } : { user }
}

export async function update(
  actor: AuthContext,
  userId: string,
  input: UpdateUserInput,
): Promise<repo.UserSummary> {
  const before = await get(userId)

  const roleChanges = input.role !== undefined && input.role !== before.role
  const deactivates = input.isActive === false && before.isActive

  // Plan section 7.2, LAST_ADMIN: the system must not be left without an admin.
  if ((roleChanges || deactivates) && before.role === 'admin' && before.isActive) {
    const otherAdmins = await repo.countOtherActiveAdmins(userId)
    if (otherAdmins === 0) {
      throw errors.conflict(
        'LAST_ADMIN',
        'This is the only active admin; create another admin first',
        { userId },
      )
    }
  }

  const nextRole = input.role ?? before.role

  // A user who stops being a storekeeper keeps no chamber assignments.
  const nextWarehouses =
    input.warehouseIds ?? (nextRole === 'storekeeper' ? before.warehouses.map((w) => w.id) : [])

  if (input.warehouseIds !== undefined || nextRole !== before.role) {
    await assertWarehouseAssignment(nextRole, nextWarehouses)
  }

  const bumpEpoch = roleChanges || deactivates

  await withTransaction(async (tx) => {
    await repo.updateUserRow(tx, userId, {
      fullName: input.fullName,
      role: input.role,
      isActive: input.isActive,
      bumpEpoch,
    })

    if (input.warehouseIds !== undefined || nextRole !== before.role) {
      await repo.replaceWarehouses(tx, userId, nextWarehouses)
    }

    if (bumpEpoch) {
      // The old access token carries the old role or the old active flag.
      await revokeAllRefreshTokens(tx, userId)
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'user.updated',
      entity: 'user',
      entityId: userId,
      before: {
        fullName: before.fullName,
        role: before.role,
        isActive: before.isActive,
        warehouseIds: before.warehouses.map((w) => w.id),
      },
      after: {
        fullName: input.fullName ?? before.fullName,
        role: nextRole,
        isActive: input.isActive ?? before.isActive,
        warehouseIds: nextWarehouses,
      },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(userId)
}

export async function resetPassword(
  actor: AuthContext,
  userId: string,
  temporaryPassword?: string,
): Promise<{ temporaryPassword: string }> {
  const user = await get(userId)

  const generated = temporaryPassword === undefined
  const password = temporaryPassword ?? generateTemporaryPassword()
  checkPasswordRules(password, user.username)

  const passwordHash = await hashPassword(password)

  await withTransaction(async (tx) => {
    await repo.setPassword(tx, userId, passwordHash, { mustChange: true })
    await revokeAllRefreshTokens(tx, userId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'user.password_reset',
      entity: 'user',
      entityId: userId,
      after: { mustChangePassword: true, generated },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return { temporaryPassword: password }
}

export async function deactivate(
  actor: AuthContext,
  userId: string,
  reason: string,
): Promise<repo.UserSummary> {
  const before = await get(userId)

  if (!before.isActive) {
    // Already inactive: nothing to change, and no second audit row saying so.
    return before
  }

  if (before.role === 'admin') {
    const otherAdmins = await repo.countOtherActiveAdmins(userId)
    if (otherAdmins === 0) {
      throw errors.conflict('LAST_ADMIN', 'This is the only active admin; create another admin first', {
        userId,
      })
    }
  }

  await withTransaction(async (tx) => {
    await repo.updateUserRow(tx, userId, { isActive: false, deactivatedAt: new Date(), bumpEpoch: true })
    await revokeAllRefreshTokens(tx, userId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'user.deactivated',
      entity: 'user',
      entityId: userId,
      before: { isActive: true },
      after: { isActive: false, reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(userId)
}

export async function reactivate(actor: AuthContext, userId: string): Promise<repo.UserSummary> {
  const before = await get(userId)

  if (before.isActive) {
    return before
  }

  await withTransaction(async (tx) => {
    await repo.updateUserRow(tx, userId, { isActive: true, deactivatedAt: null })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'user.reactivated',
      entity: 'user',
      entityId: userId,
      before: { isActive: false },
      after: { isActive: true },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return get(userId)
}

export async function activity(
  userId: string,
): Promise<{ movements: number; approvals: number; lastSeenAt: Date | null; lastLoginAt: Date | null }> {
  await get(userId) // 404 for an unknown id, before running the counts
  return repo.activityOf(userId)
}
