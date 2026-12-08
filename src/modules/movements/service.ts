/**
 * The ledger rules (plan sections 5.7, 5.8, 6.4, 7.3 and 7.11).
 *
 * Every function here follows the same four steps, in this order, inside one
 * transaction:
 *
 *   1. lock the balance row (SELECT ... FOR UPDATE)
 *   2. read the current quantity from that locked row
 *   3. refuse if the result would be negative, with the 409 body from 7.3
 *   4. write the movement and the new balance, and the audit row
 *
 * Steps 1 and 2 are why two phones cannot both dispatch the last carton: the
 * second one waits for the lock, then reads the new number and fails cleanly.
 * Nothing is reserved and nothing is retried behind the user's back.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as batchesRepo from '../batches/repository.js'
import * as repo from './repository.js'

/** What the phone can offer when a dispatch loses the race (plan section 7.3). */
const CONFLICT_ACTIONS = ['adjust_quantity', 'cancel', 'send_to_admin']

function insufficientStock(
  batch: repo.BatchContext,
  available: number,
  requested: number,
  rowVersion: number,
) {
  return errors.conflict('INSUFFICIENT_STOCK', `Only ${available} cartons remain in this batch`, {
    batch: {
      id: batch.id,
      warehouse: { code: batch.warehouseCode },
      item: { code: batch.itemCode, nameEn: batch.itemNameEn },
      productionDate: batch.productionDate,
      expiryDate: batch.expiryDate,
    },
    requested,
    available,
    batchVersion: rowVersion,
    actions: CONFLICT_ACTIONS,
  })
}

/** The movement date cannot be in the future (422, plan section 7.11). */
function refuseFutureDate(movementDate: string): void {
  const today = new Date().toISOString().slice(0, 10)
  if (movementDate > today) {
    throw errors.validationFailed([
      { path: 'movementDate', message: 'A movement cannot be dated in the future' },
    ])
  }
}

type Locked = {
  balance: repo.LockedBalance
  batch: repo.BatchContext
}

/** Steps 1 and 2, shared by every movement type. */
async function lockOrFail(tx: Parameters<Parameters<typeof withTransaction>[0]>[0], batchId: string): Promise<Locked> {
  const balance = await repo.lockBalance(tx, batchId)
  if (balance === undefined) throw errors.notFound('Batch')

  const batch = await repo.batchContext(tx, batchId)
  if (batch === undefined) throw errors.notFound('Batch')

  return { balance, batch }
}

export type MovementInput = {
  batchId: string
  qty: number
  movementDate: string
  note?: string
  permitNo?: string
  permitPassNo?: string
  destinationId?: string
  receiverName?: string
  overrideReason?: string
}

export async function inflow(actor: AuthContext, input: MovementInput): Promise<repo.MovementRow> {
  refuseFutureDate(input.movementDate)

  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)

    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'inflow',
      qty: input.qty,
      qtyDelta: input.qty,
      movementDate: input.movementDate,
      permitId: null,
      destinationId: null,
      receiverName: null,
      storekeeperUserId: actor.userId,
      approvedBy: null,
      reversesMovementId: null,
      reason: input.note ?? null,
      deviceId: actor.deviceId,
    })

    await repo.updateBalance(tx, input.batchId, balance.qtyOnHand + input.qty)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'movement.inflow',
      entity: 'movement',
      entityId: inserted.id,
      after: { batchId: batch.id, qty: input.qty, movementDate: input.movementDate },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return (await repo.findById(id))!
}

export async function outflow(actor: AuthContext, input: MovementInput): Promise<repo.MovementRow> {
  refuseFutureDate(input.movementDate)
  if (input.permitNo === undefined) {
    throw errors.validationFailed([{ path: 'permitNo', message: 'An outflow needs a permit number' }])
  }

  const permitNo = input.permitNo
  const permitYear = Number(input.movementDate.slice(0, 4))

  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)

    // Expired at the movement date: the plan refuses it unless an admin says
    // why (409 BATCH_EXPIRED). The actor is an admin on this route, so the
    // override is the reason itself, and it is stored on the movement.
    if (batch.expiryDate < input.movementDate && input.overrideReason === undefined) {
      throw errors.conflict('BATCH_EXPIRED', 'This batch was expired on that date', {
        batch: { id: batch.id, expiryDate: batch.expiryDate },
        movementDate: input.movementDate,
        actions: ['override', 'cancel'],
      })
    }

    const permit = await repo.insertPermit(tx, {
      warehouseId: batch.warehouseId,
      permitYear,
      permitNo,
      permitPassNo: input.permitPassNo ?? null,
    })

    if (permit === undefined) {
      // The number is taken in this chamber and year. Name the record that has
      // it, so the storekeeper does not have to go looking (plan section 6.4).
      const holder = await repo.findPermitHolder(tx, {
        warehouseId: batch.warehouseId,
        permitYear,
        permitNo,
      })
      throw errors.conflict('PERMIT_DUPLICATE', `Permit ${permitNo} is already used in this chamber`, {
        permitNo,
        permitYear,
        existingMovementId: holder?.movementId ?? null,
        existingMovementDate: holder?.movementDate ?? null,
        existingItemCode: holder?.itemCode ?? null,
        existingStorekeeper: holder?.storekeeper ?? null,
      })
    }

    const available = balance.qtyOnHand
    if (available < input.qty) {
      throw insufficientStock(batch, available, input.qty, balance.rowVersion)
    }

    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'outflow',
      qty: input.qty,
      qtyDelta: -input.qty,
      movementDate: input.movementDate,
      permitId: permit.id,
      destinationId: input.destinationId ?? null,
      receiverName: input.receiverName ?? null,
      storekeeperUserId: actor.userId,
      approvedBy: null,
      reversesMovementId: null,
      reason: input.overrideReason ?? input.note ?? null,
      deviceId: actor.deviceId,
    })

    await repo.updateBalance(tx, input.batchId, available - input.qty)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'movement.outflow',
      entity: 'movement',
      entityId: inserted.id,
      after: { batchId: batch.id, qty: input.qty, permitNo, movementDate: input.movementDate },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return (await repo.findById(id))!
}

export async function returned(actor: AuthContext, input: MovementInput): Promise<repo.MovementRow> {
  refuseFutureDate(input.movementDate)

  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)

    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'return',
      qty: input.qty,
      qtyDelta: input.qty,
      movementDate: input.movementDate,
      permitId: null,
      destinationId: null,
      receiverName: null,
      storekeeperUserId: actor.userId,
      approvedBy: null,
      reversesMovementId: null,
      reason: input.note ?? null,
      deviceId: actor.deviceId,
    })

    await repo.updateBalance(tx, input.batchId, balance.qtyOnHand + input.qty)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'movement.return',
      entity: 'movement',
      entityId: inserted.id,
      after: { batchId: batch.id, qty: input.qty, movementDate: input.movementDate },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return (await repo.findById(id))!
}

export async function adjustment(
  actor: AuthContext,
  input: { batchId: string; qtyDelta: number; reason: string; movementDate: string },
): Promise<repo.MovementRow> {
  refuseFutureDate(input.movementDate)

  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)

    const next = balance.qtyOnHand + input.qtyDelta
    if (next < 0) {
      throw insufficientStock(batch, balance.qtyOnHand, Math.abs(input.qtyDelta), balance.rowVersion)
    }

    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'adjustment',
      qty: Math.abs(input.qtyDelta),
      qtyDelta: input.qtyDelta,
      movementDate: input.movementDate,
      permitId: null,
      destinationId: null,
      receiverName: null,
      storekeeperUserId: actor.userId,
      // The CHECK on the table requires an approver on an adjustment. The admin
      // posting it is that approver; Phase 4 adds the second-person path.
      approvedBy: actor.userId,
      reversesMovementId: null,
      reason: input.reason,
      deviceId: actor.deviceId,
    })

    await repo.updateBalance(tx, input.batchId, next)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'movement.adjustment',
      entity: 'movement',
      entityId: inserted.id,
      before: { qtyOnHand: balance.qtyOnHand },
      after: { qtyOnHand: next, qtyDelta: input.qtyDelta, reason: input.reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return (await repo.findById(id))!
}

export async function reverse(
  actor: AuthContext,
  movementId: string,
  reason: string,
): Promise<repo.MovementRow> {
  const id = await withTransaction(async (tx) => {
    const original = await repo.findByIdInTx(tx, movementId)
    if (original === undefined) throw errors.notFound('Movement')

    const existing = await repo.findReversalOf(tx, movementId)
    if (existing !== undefined) {
      throw errors.conflict('ALREADY_REVERSED', 'This movement was already reversed', {
        movementId,
        reversalId: existing.id,
      })
    }

    const { balance, batch } = await lockOrFail(tx, original.batchId)

    // The reversal undoes exactly what the original did: an outflow comes back
    // in, an inflow goes out. That is why the delta is the negative of the
    // original rather than a number the caller supplies.
    const delta = -original.qtyDelta
    const next = balance.qtyOnHand + delta

    if (next < 0) {
      throw insufficientStock(batch, balance.qtyOnHand, Math.abs(delta), balance.rowVersion)
    }

    const inserted = await repo.insertMovement(tx, {
      batchId: original.batchId,
      type: 'reversal',
      qty: Math.abs(delta),
      qtyDelta: delta,
      movementDate: new Date().toISOString().slice(0, 10),
      permitId: null,
      destinationId: null,
      receiverName: null,
      storekeeperUserId: actor.userId,
      approvedBy: actor.userId,
      reversesMovementId: movementId,
      reason,
      deviceId: actor.deviceId,
    })

    await repo.updateBalance(tx, original.batchId, next)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'movement.reversed',
      entity: 'movement',
      entityId: inserted.id,
      before: { movementId, qtyDelta: original.qtyDelta },
      after: { reversalId: inserted.id, qtyDelta: delta, reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return inserted.id
  })

  return (await repo.findById(id))!
}

export async function list(filters: repo.MovementListFilters): Promise<repo.MovementRow[]> {
  return repo.list(filters)
}

export async function get(id: string): Promise<repo.MovementRow> {
  const movement = await repo.findById(id)
  if (movement === undefined) throw errors.notFound('Movement')
  return movement
}

export async function forBatch(batchId: string, limit: number): Promise<repo.MovementRow[]> {
  return repo.forBatch(batchId, limit)
}

/** Used by /health (plan section 5.8): zero means every balance ties out. */
export async function integrity(): Promise<{ mismatchedBatches: number }> {
  const rows = await repo.balanceMismatches()
  return { mismatchedBatches: rows.length }
}
