/**
 * Chamber rules (plan section 7.8).
 *
 * Two things worth knowing:
 *
 *   - a storekeeper only ever sees their own chambers, and that is decided here
 *     from the assignment table, not by the client asking for a filter;
 *   - a supervisor must be an active user. The schema allows the column to be
 *     null, so "no supervisor yet" is a valid state, but a supervisor id that
 *     points at a deactivated account is not.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export async function list(
  actor: AuthContext,
  input: { active?: boolean },
): Promise<repo.WarehouseRow[]> {
  return repo.list({
    active: input.active,
    // An empty array is meaningful: a storekeeper with no assignment sees no
    // chambers at all, rather than every chamber.
    scopeWarehouseIds: actor.role === 'storekeeper' ? actor.warehouseIds : undefined,
  })
}

async function assertSupervisor(userId: string | null | undefined): Promise<void> {
  if (userId === null || userId === undefined) return

  const user = await repo.findActiveUser(userId)
  if (user === undefined) {
    throw errors.validationFailed([
      { path: 'supervisorUserId', message: 'no active user has that id' },
    ])
  }
}

export async function create(
  actor: AuthContext,
  input: { code: string; nameAr: string; nameEn?: string; supervisorUserId?: string; sortOrder: number },
): Promise<repo.WarehouseRow> {
  const existing = await repo.findIdByCode(input.code)
  if (existing !== null) {
    throw errors.conflict('WAREHOUSE_CODE_TAKEN', 'That chamber code is already taken', {
      code: input.code,
    })
  }

  await assertSupervisor(input.supervisorUserId)

  const id = await withTransaction(async (tx) => {
    const inserted = await repo.insert(tx, {
      code: input.code,
      nameAr: input.nameAr,
      nameEn: input.nameEn ?? null,
      supervisorUserId: input.supervisorUserId ?? null,
      sortOrder: input.sortOrder,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'warehouse.created',
      entity: 'warehouse',
      entityId: inserted.id,
      after: input,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  const created = await repo.findById(id)
  if (created === undefined) throw errors.notFound('Chamber')
  return created
}

export async function update(
  actor: AuthContext,
  id: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    supervisorUserId?: string | null
    isActive?: boolean
    sortOrder?: number
  },
): Promise<repo.WarehouseRow> {
  const before = await repo.findById(id)
  if (before === undefined) throw errors.notFound('Chamber')

  await assertSupervisor(patch.supervisorUserId)

  await withTransaction(async (tx) => {
    await repo.update(tx, id, patch)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'warehouse.updated',
      entity: 'warehouse',
      entityId: id,
      before: {
        nameAr: before.nameAr,
        nameEn: before.nameEn,
        supervisorUserId: before.supervisorUserId,
        isActive: before.isActive,
        sortOrder: before.sortOrder,
      },
      after: patch,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const updated = await repo.findById(id)
  if (updated === undefined) throw errors.notFound('Chamber')
  return updated
}
