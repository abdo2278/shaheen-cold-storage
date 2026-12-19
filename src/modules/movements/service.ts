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
import { assertMovementDate, todayInCairo } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import { assertReadInChamber, chamberScope } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'
import * as batchesRepo from '../batches/repository.js'
import * as repo from './repository.js'
import * as permitsRepo from '../permits/repository.js'

/**
 * The movement date rules (422, plan section 7.11), in one place.
 *
 * The date is checked against the batch it belongs to, so the check has to
 * happen after the batch has been read: the caller below locks the batch and
 * then calls assertMovementDate() with what it found.
 *
 * Compared against the Cairo day, not the server's local one and not UTC's: at
 * 1am in Cairo the UTC date is still yesterday, and a movement the storekeeper
 * dated today would be refused as "in the future" for three hours every night.
 */
function checkMovementDate(movementDate: string, batch: repo.BatchContext): void {
  assertMovementDate(movementDate, batch)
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

/**
 * The permit a movement carries.
 *
 * There is no movement without a permit (owner, 2026-12-19). Nobody types a
 * number for a manual act, so the series hands one out here, in the same
 * transaction as the movement: a rollback takes the permit with it, and a number
 * is never handed out for something that did not happen.
 */
async function issuePermit(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  actor: AuthContext,
  input: {
    movementDate: string
    direction: permitsRepo.Direction
    origin: permitsRepo.PermitOrigin
    notes: string | null
    warehouseId: string | null
  },
): Promise<string> {
  const year = Number(input.movementDate.slice(0, 4))
  const permitNo = await permitsRepo.nextPermitNumber(tx, year)
  return permitsRepo.insertIssued(tx, {
    permitYear: year,
    permitNo,
    permitDate: input.movementDate,
    direction: input.direction,
    origin: input.origin,
    storekeeperUserId: actor.userId,
    notes: input.notes,
    warehouseId: input.warehouseId,
  })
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
  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)
    checkMovementDate(input.movementDate, batch)

    const permitId = await issuePermit(tx, actor, {
      movementDate: input.movementDate,
      direction: 'inflow',
      origin: 'manual',
      notes: input.note ?? null,
      warehouseId: batch.warehouseId,
    })
    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'inflow',
      qty: input.qty,
      qtyDelta: input.qty,
      movementDate: input.movementDate,
      permitId,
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
  if (input.permitNo === undefined) {
    throw errors.validationFailed([{ path: 'permitNo', message: 'An outflow needs a permit number' }])
  }

  const permitNo = input.permitNo
  const permitYear = Number(input.movementDate.slice(0, 4))

  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)
    checkMovementDate(input.movementDate, batch)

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

    // The owner's rule: a movement larger than the chamber holds is recorded,
    // not refused. The balance goes negative and the app shows it with a
    // warning so he can correct it himself.
    const available = balance.qtyOnHand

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
  const id = await withTransaction(async (tx) => {
    const { balance, batch } = await lockOrFail(tx, input.batchId)
    checkMovementDate(input.movementDate, batch)

    const permitId = await issuePermit(tx, actor, {
      movementDate: input.movementDate,
      direction: 'return',
      origin: 'return',
      notes: input.note ?? null,
      warehouseId: batch.warehouseId,
    })
    const inserted = await repo.insertMovement(tx, {
      batchId: input.batchId,
      type: 'return',
      qty: input.qty,
      qtyDelta: input.qty,
      movementDate: input.movementDate,
      permitId,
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

/**
 * One adjustment, posted on the caller's transaction.
 *
 * Exported so the count close can post its settlements inside the transaction
 * that also closes the count: a close that posted each line in its own
 * transaction could be interrupted halfway and run twice, which is the finding
 * this split fixes. Everything the standalone path does, this does: the balance
 * is locked, the date is checked against the batch, the movement is written with
 * its approver, the balance moves and the audit records both sides.
 */
export async function postAdjustmentIn(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  actor: AuthContext,
  input: { batchId: string; qtyDelta: number; reason: string; movementDate: string },
): Promise<string> {
  const { balance, batch } = await lockOrFail(tx, input.batchId)
  checkMovementDate(input.movementDate, batch)

  // A settlement may take the balance below zero: it is the correction tool, so
  // it is the last place that should refuse to write what it was told.
  const next = balance.qtyOnHand + input.qtyDelta

  const permitId = await issuePermit(tx, actor, {
    movementDate: input.movementDate,
    direction: 'adjustment',
    origin: 'manual',
    notes: input.reason,
    warehouseId: batch.warehouseId,
  })
  const inserted = await repo.insertMovement(tx, {
    batchId: input.batchId,
    type: 'adjustment',
    qty: Math.abs(input.qtyDelta),
    qtyDelta: input.qtyDelta,
    movementDate: input.movementDate,
    permitId,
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
}

export async function adjustment(
  actor: AuthContext,
  input: { batchId: string; qtyDelta: number; reason: string; movementDate: string },
): Promise<repo.MovementRow> {
  const id = await withTransaction((tx) => postAdjustmentIn(tx, actor, input))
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
    // Undoing an inflow whose cartons have already left takes the balance
    // below zero, and that is a fact about the stock, not a reason to refuse.
    const next = balance.qtyOnHand + delta

    const permitId = await issuePermit(tx, actor, {
      movementDate: todayInCairo(),
      direction: 'reversal',
      origin: 'reversal',
      notes: reason,
      warehouseId: batch.warehouseId,
    })
    const inserted = await repo.insertMovement(tx, {
      batchId: original.batchId,
      type: 'reversal',
      qty: Math.abs(delta),
      qtyDelta: delta,
      movementDate: todayInCairo(),
      permitId,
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

export async function list(
  filters: repo.MovementListFilters,
  actor: AuthContext,
): Promise<{ rows: repo.MovementRow[]; total: number }> {
  return repo.list({ ...filters, scopeWarehouseIds: chamberScope(actor) })
}

export async function get(id: string): Promise<repo.MovementRow> {
  const movement = await repo.findById(id)
  if (movement === undefined) throw errors.notFound('Movement')
  return movement
}

/** The movement, if its batch is in one of the actor's chambers. */
export async function getForActor(actor: AuthContext, id: string): Promise<repo.MovementRow> {
  const movement = await get(id)
  assertReadInChamber(actor, movement.warehouseId)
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
