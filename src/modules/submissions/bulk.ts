/**
 * Bulk decisions, the queue, the aging list and the admin's conflict resolution
 * (plan sections 7.13, 8.2.1 and table 46).
 *
 * The shape that matters: a bulk approve is a loop of ordinary approvals, each in
 * its own transaction, and a failure on one item does not roll back the others.
 * Partial success is the normal case, because a chamber's stock moves between the
 * moment the admin selects twelve rows and the moment the twelfth is written.
 *
 * Every approval writes its own audit row inside its transaction (the single
 * approve path does that), and the bulk action writes one more row naming the ids
 * it was given and what came back, so the record shows both the individual
 * decisions and the action that produced them.
 */
import { randomUUID } from 'node:crypto'
import { query, queryOne, withTransaction } from '../../db/pool.js'
import { AppError, errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'
import { approve, reject } from './service.js'
import { isQuantity } from '../../lib/quantities.js'

export type BulkFailure = {
  id: string
  code: string
  message: string
  available?: number
  requested?: number
}

export type BulkApproveResult = {
  bulkActionId: string
  approved: number
  failed: BulkFailure[]
  totalQty: number
  auditEntries: number
}

export type BulkRejectResult = {
  bulkActionId: string
  rejected: number
  failed: BulkFailure[]
}

function toFailure(id: string, error: unknown): BulkFailure {
  if (error instanceof AppError) {
    const details = (error.details ?? {}) as { available?: number; requested?: number }
    return {
      id,
      code: error.code,
      message: error.message,
      ...(typeof details.available === 'number' ? { available: details.available } : {}),
      ...(typeof details.requested === 'number' ? { requested: details.requested } : {}),
    }
  }
  return { id, code: 'INTERNAL', message: 'This submission could not be decided' }
}

export async function bulkApprove(
  actor: AuthContext,
  ids: string[],
  note?: string,
): Promise<BulkApproveResult> {
  const bulkActionId = randomUUID()
  const failed: BulkFailure[] = []
  let approved = 0
  let totalQty = 0

  for (const id of ids) {
    try {
      const result = await approve(actor, id, note)
      approved += 1
      totalQty += result.submission.qtyRequested
    } catch (error) {
      failed.push(toFailure(id, error))
    }
  }

  await withTransaction((tx) =>
    appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'submission.bulk_approved',
      entity: 'submission_bulk_action',
      entityId: bulkActionId,
      after: { ids, approved, failed, totalQty, note: note ?? null },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    }),
  )

  return { bulkActionId, approved, failed, totalQty, auditEntries: approved + 1 }
}

export async function bulkReject(
  actor: AuthContext,
  ids: string[],
  reason: string,
  notes?: Record<string, string>,
): Promise<BulkRejectResult> {
  const bulkActionId = randomUUID()
  const failed: BulkFailure[] = []
  let rejected = 0

  for (const id of ids) {
    try {
      await reject(actor, id, notes?.[id] ?? reason)
      rejected += 1
    } catch (error) {
      failed.push(toFailure(id, error))
    }
  }

  await withTransaction((tx) =>
    appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'submission.bulk_rejected',
      entity: 'submission_bulk_action',
      entityId: bulkActionId,
      after: { ids, rejected, failed, reason },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    }),
  )

  return { bulkActionId, rejected, failed }
}

export type PendingRow = repo.SubmissionRow & { availableQty: number }

/**
 * The approval queue with the reviewer's evidence on each row (plan 8.2.1): the
 * batch, what was asked for, what is available right now, permit, destination,
 * receiver, storekeeper and when it was recorded. Newest first, which is the
 * order the queue is worked in; the aging list is a separate report.
 */
export async function pending(filters: {
  warehouseId?: string
  storekeeperId?: string
  from?: string
  to?: string
  limit: number
}): Promise<PendingRow[]> {
  const rows = await repo.list({ ...filters, status: 'pending' })
  if (rows.length === 0) return []

  const balances = await query<{ batchId: string; availableQty: number }>(
    `SELECT batch_id AS "batchId", qty_on_hand AS "availableQty"
       FROM batch_balances
      WHERE batch_id = ANY($1::uuid[])`,
    [rows.map((row) => row.batchId)],
  )
  const byBatch = new Map(balances.map((row) => [row.batchId, row.availableQty]))
  return rows.map((row) => ({ ...row, availableQty: byBatch.get(row.batchId) ?? 0 }))
}

export type AgingBucket = {
  /** The chamber, as an id, its code and its Arabic name. The overview shows the
   * name: a backlog row that reads CH-1 makes the office look the code up. */
  warehouseId: string | null
  warehouseCode: string | null
  warehouseNameAr: string | null
  storekeeper: string | null
  count: number
  oldestHours: number
}

/**
 * The aging list (plan table 57): pending submissions older than the given hours,
 * grouped by chamber or by storekeeper.
 *
 * This is a report about how long a decision has waited. It does not order the
 * queue and it never picks a batch: nothing in the system allocates or chooses by
 * age, and this reads age only to make the backlog visible.
 */
export async function aging(olderThanHours: number, groupBy: 'warehouse' | 'storekeeper'): Promise<AgingBucket[]> {
  // Grouped by the chamber's id, so a chamber is one row and a renamed chamber
  // never splits its backlog in two.
  const byWarehouse = groupBy === 'warehouse'
  return query<AgingBucket>(
    `SELECT ${byWarehouse ? 'w.id' : 'NULL'} AS "warehouseId",
            ${byWarehouse ? 'w.code' : 'NULL'} AS "warehouseCode",
            ${byWarehouse ? 'w.name_ar' : 'NULL'} AS "warehouseNameAr",
            ${byWarehouse ? 'NULL' : 'u.username'} AS "storekeeper",
            count(*)::int AS "count",
            round(max(extract(epoch FROM (now() - s.received_at)) / 3600)::numeric, 1)::float8 AS "oldestHours"
       FROM dispatch_submissions s
       JOIN batches b ON b.id = s.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN users u ON u.id = s.storekeeper_user_id
      WHERE s.status = 'pending'
        AND s.received_at <= now() - ($1::int * interval '1 hour')
      GROUP BY ${byWarehouse ? 'w.id, w.code, w.name_ar' : 'u.id, u.username'}
      ORDER BY count(*) DESC, 1, 4`,
    [olderThanHours],
  )
}

/**
 * The admin's path out of a conflict (plan table 45, 8.1).
 *
 * accept_current takes what is actually there now, amend takes the quantity the
 * admin types, reject closes the record. accept_current and amend both put the
 * submission back to pending with the new quantity and then run the ordinary
 * approve path, so stock moves in exactly one place and the audit row is the same
 * one a normal approval writes.
 */
export async function resolveConflict(
  actor: AuthContext,
  id: string,
  input: { action: 'accept_current' | 'reject' | 'amend'; qty?: number; reason?: string },
): Promise<{ submission: repo.SubmissionRow; movementId?: string }> {
  const submission = await repo.findById(id)
  if (submission === undefined) throw errors.notFound('Submission')
  if (submission.status !== 'conflict') {
    throw errors.conflict('NOT_A_CONFLICT', 'This submission is not waiting on a conflict', { status: submission.status })
  }

  if (input.action === 'reject') {
    const reason = input.reason?.trim()
    if (!reason) throw errors.validationFailed([{ path: 'reason', message: 'A reason is required to reject' }])
    const rejected = await reject(actor, id, reason)
    await withTransaction((tx) =>
      appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'submission.conflict_rejected',
        entity: 'submission',
        entityId: id,
        after: { reason },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      }),
    )
    return { submission: rejected }
  }

  const balance = await queryOne<{ availableQty: number }>(
    `SELECT qty_on_hand AS "availableQty" FROM batch_balances WHERE batch_id = $1`,
    [submission.batchId],
  )
  const available = balance?.availableQty ?? 0

  const qty =
    input.action === 'accept_current' ? Math.min(submission.qtyRequested, available) : Number(input.qty ?? 0)

  if (!isQuantity(qty) || qty <= 0) {
    throw errors.validationFailed([
      { path: 'qty', message: `Nothing is available in this batch (${available} cartons)` },
    ])
  }
  if (qty > submission.qtyRequested) {
    throw errors.validationFailed([{ path: 'qty', message: 'The amended quantity is larger than the request' }])
  }

  // Back to pending with the decided quantity, then the ordinary approve path:
  // the balance lock, the outflow and the audit row all happen there.
  await withTransaction(async (tx) => {
    await tx.query(`UPDATE dispatch_submissions SET qty_requested = $2, status = 'pending', conflict_detail = NULL WHERE id = $1`, [
      id,
      qty,
    ])
  })

  const result = await approve(actor, id, input.reason ?? `Conflict resolved: ${input.action}`)
  return { submission: result.submission, movementId: result.movementId }
}
