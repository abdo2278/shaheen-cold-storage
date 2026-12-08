/**
 * SQL for dispatch submissions (plan section 7.12).
 *
 * The submission row is the phone's record of what it did while it was offline,
 * so every read here returns enough for the admin to decide without opening
 * anything else: the batch, the item, the chamber, the permit and the quantity.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type SubmissionStatus = 'pending' | 'approved' | 'rejected' | 'conflict' | 'cancelled'

export type SubmissionRow = {
  id: string
  clientUuid: string
  batchId: string
  warehouseId: string
  warehouseCode: string
  itemId: string
  itemCode: string
  itemNameAr: string
  qtyRequested: number
  permitNo: string
  permitPassNo: string | null
  destinationId: string | null
  receiverName: string | null
  notes: string | null
  storekeeperUserId: string
  storekeeperUsername: string
  deviceId: string
  recordedAtDevice: string
  receivedAt: string
  snapshotQtyAtRecord: number | null
  status: SubmissionStatus
  conflictDetail: unknown
  movementId: string | null
  decidedBy: string | null
  decidedAt: string | null
  decisionReason: string | null
}

const SUBMISSION_SELECT = `
  SELECT s.id,
         s.client_uuid AS "clientUuid",
         s.batch_id AS "batchId",
         b.warehouse_id AS "warehouseId",
         w.code AS "warehouseCode",
         b.item_id AS "itemId",
         i.code AS "itemCode",
         i.name_ar AS "itemNameAr",
         s.qty_requested AS "qtyRequested",
         s.permit_no AS "permitNo",
         s.permit_pass_no AS "permitPassNo",
         s.destination_id AS "destinationId",
         s.receiver_name AS "receiverName",
         s.notes,
         s.storekeeper_user_id AS "storekeeperUserId",
         u.username AS "storekeeperUsername",
         s.device_id AS "deviceId",
         s.recorded_at_device::text AS "recordedAtDevice",
         s.received_at::text AS "receivedAt",
         s.snapshot_qty_at_record AS "snapshotQtyAtRecord",
         s.status,
         s.conflict_detail AS "conflictDetail",
         s.movement_id AS "movementId",
         s.decided_by AS "decidedBy",
         s.decided_at::text AS "decidedAt",
         s.decision_reason AS "decisionReason"
    FROM dispatch_submissions s
    JOIN batches b ON b.id = s.batch_id
    JOIN warehouses w ON w.id = b.warehouse_id
    JOIN items i ON i.id = b.item_id
    JOIN users u ON u.id = s.storekeeper_user_id
`

export async function findById(id: string): Promise<SubmissionRow | undefined> {
  return queryOne<SubmissionRow>(`${SUBMISSION_SELECT} WHERE s.id = $1`, [id])
}

export async function findByClientUuid(clientUuid: string): Promise<SubmissionRow | undefined> {
  return queryOne<SubmissionRow>(`${SUBMISSION_SELECT} WHERE s.client_uuid = $1`, [clientUuid])
}

/** The row lock an approve or reject takes first (plan section 5.7, table 28). */
export async function lockById(tx: Tx, id: string): Promise<{ id: string; status: SubmissionStatus } | undefined> {
  const result = await tx.query<{ id: string; status: SubmissionStatus }>(
    'SELECT id, status FROM dispatch_submissions WHERE id = $1 FOR UPDATE',
    [id],
  )
  return result.rows[0]
}

export async function insert(
  tx: Tx,
  input: {
    clientUuid: string
    batchId: string
    qtyRequested: number
    permitNo: string
    permitPassNo: string | null
    destinationId: string | null
    receiverName: string | null
    notes: string | null
    storekeeperUserId: string
    deviceId: string
    recordedAtDevice: string
    snapshotQtyAtRecord: number | null
    status: SubmissionStatus
    conflictDetail: unknown
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO dispatch_submissions
       (client_uuid, batch_id, qty_requested, permit_no, permit_pass_no, destination_id,
        receiver_name, notes, storekeeper_user_id, device_id, recorded_at_device,
        snapshot_qty_at_record, status, conflict_detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz, $12, $13, $14::jsonb)
     RETURNING id`,
    [
      input.clientUuid,
      input.batchId,
      input.qtyRequested,
      input.permitNo,
      input.permitPassNo,
      input.destinationId,
      input.receiverName,
      input.notes,
      input.storekeeperUserId,
      input.deviceId,
      input.recordedAtDevice,
      input.snapshotQtyAtRecord,
      input.status,
      input.conflictDetail === null ? null : JSON.stringify(input.conflictDetail),
    ],
  )
  return result.rows[0]!
}

export async function decide(
  tx: Tx,
  id: string,
  input: {
    status: SubmissionStatus
    decidedBy: string
    reason: string | null
    movementId: string | null
    conflictDetail?: unknown
  },
): Promise<void> {
  await tx.query(
    `UPDATE dispatch_submissions
        SET status = $2,
            decided_by = $3,
            decided_at = now(),
            decision_reason = $4,
            movement_id = COALESCE($5::uuid, movement_id),
            conflict_detail = COALESCE($6::jsonb, conflict_detail)
      WHERE id = $1`,
    [
      id,
      input.status,
      input.decidedBy,
      input.reason,
      input.movementId,
      input.conflictDetail === undefined ? null : JSON.stringify(input.conflictDetail),
    ],
  )
}

export type ListFilters = {
  status?: SubmissionStatus
  warehouseId?: string
  storekeeperId?: string
  from?: string
  to?: string
  limit: number
}

export async function list(filters: ListFilters): Promise<SubmissionRow[]> {
  const params: unknown[] = []
  const where: string[] = []

  if (filters.status !== undefined) {
    params.push(filters.status)
    where.push(`s.status = $${params.length}`)
  }
  if (filters.warehouseId !== undefined) {
    params.push(filters.warehouseId)
    where.push(`b.warehouse_id = $${params.length}`)
  }
  if (filters.storekeeperId !== undefined) {
    params.push(filters.storekeeperId)
    where.push(`s.storekeeper_user_id = $${params.length}`)
  }
  if (filters.from !== undefined) {
    params.push(filters.from)
    where.push(`s.received_at >= $${params.length}::date`)
  }
  if (filters.to !== undefined) {
    params.push(filters.to)
    where.push(`s.received_at < ($${params.length}::date + interval '1 day')`)
  }

  params.push(filters.limit)

  return query<SubmissionRow>(
    `${SUBMISSION_SELECT}
     ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY s.received_at DESC, s.id DESC
     LIMIT $${params.length}`,
    params,
  )
}

/** A storekeeper may only see chambers they are assigned to (plan section 6.3). */
export async function isAssigned(userId: string, warehouseId: string): Promise<boolean> {
  const row = await queryOne<{ ok: boolean }>(
    'SELECT true AS ok FROM user_warehouses WHERE user_id = $1 AND warehouse_id = $2',
    [userId, warehouseId],
  )
  return row !== undefined
}
