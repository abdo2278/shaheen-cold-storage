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
import { bandSql, loadThresholds } from '../../lib/expiry.js'
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'

export type WarehouseWithTotals = repo.WarehouseRow & {
  totals: { cartons: string; items: number; batches: number; bands: Record<string, string> }
}

export async function list(
  actor: AuthContext,
  input: { active?: boolean },
): Promise<WarehouseWithTotals[]> {
  const rows = await repo.list({
    active: input.active,
    // An empty array is meaningful: a storekeeper with no assignment sees no
    // chambers at all, rather than every chamber.
    scopeWarehouseIds: actor.role === 'storekeeper' ? actor.warehouseIds : undefined,
  })

  // One extra pass over the balances rather than one query per chamber.
  const thresholds = await loadThresholds()
  const totals = await repo.totalsByChamber(bandSql('b.expiry_date', thresholds))
  const byId = new Map(totals.map((row) => [row.warehouseId, row]))

  return rows.map((row) => {
    const found = byId.get(row.id)
    return {
      ...row,
      totals: {
        cartons: found?.cartons ?? '0.000',
        items: found?.items ?? 0,
        batches: found?.batches ?? 0,
        bands: found?.bands ?? {},
      },
    }
  })
}

/**
 * One chamber, its contents and its totals.
 *
 * The chamber is read first, so an empty chamber still answers with itself and
 * an empty item list. A storekeeper may only open a chamber they are assigned
 * to, and that is checked here rather than trusted from the client.
 */
export async function contents(
  actor: AuthContext,
  id: string,
): Promise<{
  warehouse: repo.WarehouseRow
  totals: { cartons: string; items: number; batches: number; bands: Record<string, string> }
  items: repo.ChamberItemRow[]
}> {
  const warehouse = await repo.findById(id)
  if (warehouse === undefined) throw errors.notFound('Chamber')
  assertChamberInScope(actor, id)

  const thresholds = await loadThresholds()
  const items = await repo.contents(id, bandSql('b.expiry_date', thresholds))

  const bands: Record<string, string> = {}
  let cartons = 0
  let batches = 0
  for (const item of items) {
    cartons += Number(item.cartons)
    batches += item.batches
    for (const [band, qty] of Object.entries(item.bands)) {
      bands[band] = (Number(bands[band] ?? 0) + Number(qty)).toFixed(3)
    }
  }

  return {
    warehouse,
    totals: { cartons: cartons.toFixed(3), items: items.length, batches, bands },
    items,
  }
}

export async function movements(
  actor: AuthContext,
  id: string,
  limit: number,
): Promise<repo.ChamberMovementRow[]> {
  const warehouse = await repo.findById(id)
  if (warehouse === undefined) throw errors.notFound('Chamber')
  assertChamberInScope(actor, id)
  return repo.movements(id, limit)
}

function assertChamberInScope(actor: AuthContext, id: string): void {
  if (actor.role === 'storekeeper' && !actor.warehouseIds.includes(id)) {
    throw errors.forbidden('masterdata.read', 'That chamber is not one of yours')
  }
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
