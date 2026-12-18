/**
 * Dispatch submissions (plan sections 7.12, 8.1 and 8.2).
 *
 * The shape of a dispatch:
 *
 *   phone records it offline  ->  POST /submissions (the queue drains later)
 *   small enough to auto-approve  ->  the outflow movement is written now
 *   otherwise                      ->  status pending, stock untouched
 *   admin approves                 ->  the outflow movement is written then
 *   admin rejects                  ->  status rejected, stock untouched
 *
 * Stock moves in exactly one place per outcome, inside the same transaction that
 * changes the submission's status, so the two can never disagree.
 *
 * Two guards matter more than the rest:
 *
 *   - client_uuid is the phone's idempotency anchor. A queue that retries after
 *     a dropped connection posts the same uuid, and this service answers with
 *     the submission that already exists instead of creating a second one.
 *   - a conflict is a *result*, not an error: the submission is stored with
 *     status 'conflict' and the section 7.3 detail, so the storekeeper can see
 *     it on the conflict screen instead of losing the record.
 */
import { queryOne, withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { assertMovementDate, assertNotFarFuture, cairoDateOf } from '../../lib/dates.js'
import { errors } from '../../lib/errors.js'
import type { AuthContext } from '../../types/fastify.js'
import * as movementsRepo from '../movements/repository.js'
import * as repo from './repository.js'

const CONFLICT_ACTIONS = ['adjust_quantity', 'cancel', 'send_to_admin']

/** Plan appendix A: quantities at or below this need no second person. */
/**
 * The one place the approval threshold is read, so the screen and the server
 * cannot disagree: the session carries this number to the form.
 */
export async function cartonThreshold(): Promise<number> {
  const row = await queryOne<{ value: number }>(
    `SELECT value_json AS "value" FROM settings WHERE key = 'approval.cartonThreshold'`,
  )
  return Number(row?.value ?? 25)
}

export type CreateSubmissionInput = {
  clientUuid: string
  batchId: string
  qty: number
  movementDate: string
  permitNo: string
  permitPassNo?: string
  destinationId?: string
  receiverName?: string
  note?: string
  snapshotQty?: number
  recordedAtDevice: string
  deviceId: string
}

export type CreateSubmissionResult = {
  submission: repo.SubmissionRow
  decision: 'pending' | 'approved'
  movementId: string | null
}

/**
 * Writes the outflow movement for a submission. The submission id goes into the
 * row at insert time because the ledger is append-only: it can never be added
 * afterwards.
 */
async function writeOutflow(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  actor: AuthContext,
  input: {
    submissionId: string
    batchId: string
    warehouseId: string
    qty: number
    movementDate: string
    permitNo: string
    permitPassNo: string | null
    destinationId: string | null
    receiverName: string | null
    note: string | null
    /** The storekeeper whose permit this is. On approval the actor is the admin
     *  deciding, so the row must name the man who recorded it. */
    storekeeperUserId?: string
  },
): Promise<{ movementId: string }> {
  const owner = input.storekeeperUserId ?? actor.userId
  const permitYear = Number(input.movementDate.slice(0, 4))

  const permit = await movementsRepo.insertPermit(tx, {
    warehouseId: input.warehouseId,
    permitYear,
    permitNo: input.permitNo,
    permitPassNo: input.permitPassNo,
    storekeeperUserId: owner,
    permitDate: input.movementDate,
  })

  if (permit === undefined) {
    const holder = await movementsRepo.findPermitHolder(tx, {
      warehouseId: input.warehouseId,
      permitYear,
      permitNo: input.permitNo,
    })
    throw errors.conflict('PERMIT_DUPLICATE', `Permit ${input.permitNo} is already used in this chamber`, {
      permitNo: input.permitNo,
      permitYear,
      existingMovementId: holder?.movementId ?? null,
      existingMovementDate: holder?.movementDate ?? null,
      existingItemCode: holder?.itemCode ?? null,
      existingStorekeeper: holder?.storekeeper ?? null,
    })
  }

  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO movements
       (batch_id, type, qty, qty_delta, movement_date, permit_id, destination_id,
        receiver_name, storekeeper_user_id, reason, device_id, submission_id)
     VALUES ($1, 'outflow', $2, -($2::numeric), $3::date, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      input.batchId,
      input.qty,
      input.movementDate,
      permit.id,
      input.destinationId,
      input.receiverName,
      owner,
      input.note,
      actor.deviceId,
      input.submissionId,
    ],
  )

  return { movementId: inserted.rows[0]!.id }
}

export async function create(actor: AuthContext, input: CreateSubmissionInput): Promise<CreateSubmissionResult> {
  // A phone whose clock is more than a day ahead would write dispatches into
  // the future, and a phone whose clock is behind would write them into the
  // past. Anything more than a day ahead is refused here, before a row exists.
  assertNotFarFuture(input.recordedAtDevice)

  // A retry of a queued submission: answer with what is already there.
  const existing = await repo.findByClientUuid(input.clientUuid)
  if (existing !== undefined) {
    return {
      submission: existing,
      decision: existing.status === 'approved' ? 'approved' : 'pending',
      movementId: existing.movementId,
    }
  }

  const threshold = await cartonThreshold()

  const id = await withTransaction(async (tx) => {
    const batch = await movementsRepo.batchContext(tx, input.batchId)
    if (batch === undefined) throw errors.notFound('Batch')

    // A storekeeper may only dispatch from their own chambers (plan 6.3).
    if (actor.role === 'storekeeper' && !(await repo.isAssigned(actor.userId, batch.warehouseId))) {
      throw errors.warehouseNotAssigned(batch.warehouseId, batch.warehouseCode)
    }

    const balance = await movementsRepo.lockBalance(tx, input.batchId)
    if (balance === undefined) throw errors.notFound('Batch')

    // The dispatch date has to obey the same rules as any other movement: not in
    // the future, not before the batch was produced.
    assertMovementDate(input.movementDate, batch)

    const conflictBase = {
      batch: {
        id: batch.id,
        warehouse: { code: batch.warehouseCode },
        item: { code: batch.itemCode, nameEn: batch.itemNameEn },
        productionDate: batch.productionDate,
        expiryDate: batch.expiryDate,
      },
      requested: input.qty,
      available: balance.qtyOnHand,
      batchVersion: balance.rowVersion,
      actions: CONFLICT_ACTIONS,
    }

    const storeConflict = async (code: string, message: string, detail: unknown) => {
      const row = await repo.insert(tx, {
        clientUuid: input.clientUuid,
        batchId: input.batchId,
        qtyRequested: input.qty,
        permitNo: input.permitNo,
        permitPassNo: input.permitPassNo ?? null,
        destinationId: input.destinationId ?? null,
        receiverName: input.receiverName ?? null,
        notes: input.note ?? null,
        storekeeperUserId: actor.userId,
        deviceId: input.deviceId,
        recordedAtDevice: input.recordedAtDevice,
        snapshotQtyAtRecord: input.snapshotQty ?? null,
        status: 'conflict',
        conflictDetail: { code, message, ...(detail as object) },
      })

      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'submission.conflict',
        entity: 'submission',
        entityId: row.id,
        after: { code, batchId: input.batchId, qty: input.qty },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      })

      return row.id
    }

    // The phone's number is stale: it recorded a quantity that is no longer
    // there. That is the sync conflict the phone must show, not overwrite.
    if (input.snapshotQty !== undefined && input.snapshotQty !== balance.qtyOnHand) {
      return storeConflict('BATCH_CHANGED', 'The batch changed while the phone was offline', {
        clientSnapshot: { qty: input.snapshotQty },
        ...conflictBase,
      })
    }

    if (batch.expiryDate < input.movementDate) {
      return storeConflict('BATCH_EXPIRED', 'This batch was expired on the dispatch date', conflictBase)
    }

    const holder = await movementsRepo.findPermitHolder(tx, {
      warehouseId: batch.warehouseId,
      permitYear: Number(input.movementDate.slice(0, 4)),
      permitNo: input.permitNo,
    })
    if (holder !== undefined) {
      return storeConflict('PERMIT_DUPLICATE', `Permit ${input.permitNo} is already used in this chamber`, {
        permitNo: input.permitNo,
        existingMovementId: holder.movementId,
        existingMovementDate: holder.movementDate,
        existingItemCode: holder.itemCode,
        existingStorekeeper: holder.storekeeper,
        ...conflictBase,
      })
    }

    const autoApprove = input.qty <= threshold

    const row = await repo.insert(tx, {
      clientUuid: input.clientUuid,
      batchId: input.batchId,
      qtyRequested: input.qty,
      permitNo: input.permitNo,
      permitPassNo: input.permitPassNo ?? null,
      destinationId: input.destinationId ?? null,
      receiverName: input.receiverName ?? null,
      notes: input.note ?? null,
      storekeeperUserId: actor.userId,
      deviceId: input.deviceId,
      recordedAtDevice: input.recordedAtDevice,
      snapshotQtyAtRecord: input.snapshotQty ?? null,
      status: autoApprove ? 'approved' : 'pending',
      conflictDetail: null,
    })

    if (autoApprove) {
      const { movementId } = await writeOutflow(tx, actor, {
        submissionId: row.id,
        batchId: input.batchId,
        warehouseId: batch.warehouseId,
        qty: input.qty,
        movementDate: input.movementDate,
        permitNo: input.permitNo,
        permitPassNo: input.permitPassNo ?? null,
        destinationId: input.destinationId ?? null,
        receiverName: input.receiverName ?? null,
        note: input.note ?? null,
      })

      await movementsRepo.updateBalance(tx, input.batchId, balance.qtyOnHand - input.qty)
      await repo.decide(tx, row.id, {
        status: 'approved',
        decidedBy: actor.userId,
        reason: 'auto-approved under the carton threshold',
        movementId,
      })

      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'submission.auto_approved',
        entity: 'submission',
        entityId: row.id,
        after: { batchId: input.batchId, qty: input.qty, movementId, threshold },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      })
    } else {
      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'submission.created',
        entity: 'submission',
        entityId: row.id,
        after: { batchId: input.batchId, qty: input.qty, permitNo: input.permitNo },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      })
    }

    return row.id
  })

  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')

  return {
    submission,
    decision: submission.status === 'approved' ? 'approved' : 'pending',
    movementId: submission.movementId,
  }
}

export async function approve(
  actor: AuthContext,
  id: string,
  note?: string,
): Promise<{ submission: repo.SubmissionRow; movementId: string }> {
  const movementId = await withTransaction(async (tx) => {
    const locked = await repo.lockById(tx, id)
    if (locked === undefined) throw errors.notFound('Submission')
    if (locked.status !== 'pending') {
      throw errors.conflict('ALREADY_DECIDED', 'This submission was already decided', { status: locked.status })
    }

    const submission = await repo.findById(id)
    if (submission === undefined) throw errors.notFound('Submission')

    const balance = await movementsRepo.lockBalance(tx, submission.batchId)
    if (balance === undefined) throw errors.notFound('Batch')

    // No stock check: the owner's rule is that a dispatch larger than the
    // chamber held is recorded and the balance goes negative, with a warning
    // beside it, rather than refused at the desk.

    const written = await writeOutflow(tx, actor, {
      submissionId: id,
      batchId: submission.batchId,
      warehouseId: submission.warehouseId,
      qty: submission.qtyRequested,
      movementDate: submission.recordedAtDevice.slice(0, 10),
      permitNo: submission.permitNo,
      permitPassNo: submission.permitPassNo,
      destinationId: submission.destinationId,
      receiverName: submission.receiverName,
      note: note ?? submission.notes,
      storekeeperUserId: submission.storekeeperUserId,
    })

    await movementsRepo.updateBalance(tx, submission.batchId, balance.qtyOnHand - submission.qtyRequested)
    await repo.decide(tx, id, {
      status: 'approved',
      decidedBy: actor.userId,
      reason: note ?? null,
      movementId: written.movementId,
    })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'submission.approved',
      entity: 'submission',
      entityId: id,
      after: { movementId: written.movementId, qty: submission.qtyRequested },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })

    return written.movementId
  })

  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')
  return { submission, movementId }
}

export async function reject(actor: AuthContext, id: string, reason: string): Promise<repo.SubmissionRow> {
  await withTransaction(async (tx) => {
    const locked = await repo.lockById(tx, id)
    if (locked === undefined) throw errors.notFound('Submission')
    if (locked.status !== 'pending') {
      throw errors.conflict('ALREADY_DECIDED', 'This submission was already decided', { status: locked.status })
    }

    await repo.decide(tx, id, { status: 'rejected', decidedBy: actor.userId, reason, movementId: null })

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'submission.rejected',
      entity: 'submission',
      entityId: id,
      after: { reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')
  return submission
}

export async function cancel(actor: AuthContext, id: string, reason: string): Promise<repo.SubmissionRow> {
  await withTransaction(async (tx) => {
    const locked = await repo.lockById(tx, id)
    if (locked === undefined) throw errors.notFound('Submission')
    if (locked.status !== 'pending') {
      throw errors.conflict('ALREADY_DECIDED', 'Only a pending submission can be cancelled', { status: locked.status })
    }

    const submission = await repo.findById(id)
    if (submission === undefined) throw errors.notFound('Submission')
    if (submission.storekeeperUserId !== actor.userId) {
      throw errors.forbidden('submission.create', 'This submission is not yours')
    }

    await repo.decide(tx, id, { status: 'cancelled', decidedBy: actor.userId, reason, movementId: null })
  })

  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')
  return submission
}

export async function list(actor: AuthContext, filters: repo.ListFilters): Promise<repo.SubmissionRow[]> {
  // A storekeeper sees only their own submissions (plan section 7.12).
  const scoped =
    actor.role === 'storekeeper' ? { ...filters, storekeeperId: actor.userId } : filters

  return repo.list(scoped)
}

export async function get(actor: AuthContext, id: string): Promise<repo.SubmissionRow> {
  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')

  if (actor.role === 'storekeeper' && submission.storekeeperUserId !== actor.userId) {
    throw errors.forbidden('submission.create', 'This submission is not yours')
  }

  return submission
}
