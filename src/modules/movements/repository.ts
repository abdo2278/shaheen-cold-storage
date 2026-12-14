/**
 * SQL for the ledger (plan section 7.11 and listing 8).
 *
 * The one important line in this file is lockBalance(): SELECT ... FOR UPDATE on
 * batch_balances. Every stock change in the system goes through it, so the
 * availability check and the write cannot be split by another writer.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type MovementType = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'

export type LockedBalance = {
  batchId: string
  qtyOnHand: number
  rowVersion: number
}

export type BatchContext = {
  id: string
  warehouseId: string
  warehouseCode: string
  itemId: string
  itemCode: string
  itemNameEn: string | null
  productionDate: string
  expiryDate: string
}

export type MovementRow = {
  id: string
  batchId: string
  /**
   * The item and the chamber the movement belongs to, read with the row.
   *
   * The screen used to look these up in a separate list of batches, so any
   * movement whose batch was not in that list showed a dash where the item name
   * belongs. The ledger has to be able to name every row it shows.
   */
  itemId: string
  itemCode: string
  itemNameAr: string
  warehouseId: string
  warehouseCode: string
  warehouseNameAr: string
  productionDate: string
  expiryDate: string
  type: MovementType
  qty: number
  qtyDelta: number
  movementDate: string
  permitId: string | null
  permitNo: string | null
  permitYear: number | null
  destinationId: string | null
  destinationNameAr: string | null
  receiverName: string | null
  storekeeperUserId: string
  storekeeperUsername: string
  reason: string | null
  reversesMovementId: string | null
  /** The app itself, or the owner's workbook: the ledger reads differently for each. */
  source: 'app' | 'excel_import'
  receivedAt: string
}

/** Plan section 5.7, listing 8: the single-batch lock. */
export async function lockBalance(tx: Tx, batchId: string): Promise<LockedBalance | undefined> {
  const result = await tx.query<LockedBalance>(
    `SELECT bal.batch_id AS "batchId", bal.qty_on_hand AS "qtyOnHand", bal.row_version AS "rowVersion"
       FROM batch_balances bal
      WHERE bal.batch_id = $1
      FOR UPDATE`,
    [batchId],
  )
  return result.rows[0]
}

export async function updateBalance(tx: Tx, batchId: string, qtyOnHand: number): Promise<void> {
  await tx.query(
    `UPDATE batch_balances
        SET qty_on_hand = $2, row_version = row_version + 1, updated_at = now()
      WHERE batch_id = $1`,
    [batchId, qtyOnHand],
  )
}

/** Just enough of the batch to name it in a conflict body. */
export async function batchContext(tx: Tx, batchId: string): Promise<BatchContext | undefined> {
  const result = await tx.query<BatchContext>(
    `SELECT b.id,
            b.warehouse_id AS "warehouseId",
            w.code AS "warehouseCode",
            b.item_id AS "itemId",
            i.code AS "itemCode",
            i.name_en AS "itemNameEn",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate"
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE b.id = $1`,
    [batchId],
  )
  return result.rows[0]
}

export type InsertMovementInput = {
  batchId: string
  type: MovementType
  qty: number
  qtyDelta: number
  movementDate: string
  permitId: string | null
  destinationId: string | null
  receiverName: string | null
  storekeeperUserId: string
  approvedBy: string | null
  reversesMovementId: string | null
  reason: string | null
  deviceId: string | null
}

export async function insertMovement(tx: Tx, input: InsertMovementInput): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO movements
       (batch_id, type, qty, qty_delta, movement_date, permit_id, destination_id,
        receiver_name, storekeeper_user_id, approved_by, approved_at,
        reverses_movement_id, reason, device_id)
     VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, $10,
             CASE WHEN $10::uuid IS NULL THEN NULL ELSE now() END,
             $11, $12, $13)
     RETURNING id`,
    [
      input.batchId,
      input.type,
      input.qty,
      input.qtyDelta,
      input.movementDate,
      input.permitId,
      input.destinationId,
      input.receiverName,
      input.storekeeperUserId,
      input.approvedBy,
      input.reversesMovementId,
      input.reason,
      input.deviceId,
    ],
  )
  return result.rows[0]!
}

const MOVEMENT_SELECT = `
  SELECT m.id,
         m.batch_id AS "batchId",
         b.item_id AS "itemId",
         i.code AS "itemCode",
         i.name_ar AS "itemNameAr",
         b.warehouse_id AS "warehouseId",
         w.code AS "warehouseCode",
         w.name_ar AS "warehouseNameAr",
         b.production_date::text AS "productionDate",
         b.expiry_date::text AS "expiryDate",
         m.type,
         m.qty,
         m.qty_delta AS "qtyDelta",
         m.movement_date::text AS "movementDate",
         m.permit_id AS "permitId",
         p.permit_no AS "permitNo",
         p.permit_year AS "permitYear",
         m.destination_id AS "destinationId",
         d.name_ar AS "destinationNameAr",
         m.receiver_name AS "receiverName",
         m.storekeeper_user_id AS "storekeeperUserId",
         u.username AS "storekeeperUsername",
         m.reason,
         m.source,
         m.reverses_movement_id AS "reversesMovementId",
         m.received_at AS "receivedAt"
    FROM movements m
    JOIN batches b ON b.id = m.batch_id
    JOIN items i ON i.id = b.item_id
    JOIN warehouses w ON w.id = b.warehouse_id
    LEFT JOIN permits p ON p.id = m.permit_id
    LEFT JOIN destinations d ON d.id = m.destination_id
    JOIN users u ON u.id = m.storekeeper_user_id
`

export async function findById(id: string): Promise<MovementRow | undefined> {
  return queryOne<MovementRow>(`${MOVEMENT_SELECT} WHERE m.id = $1`, [id])
}

/** A reversal already posted for this movement, if any (409 ALREADY_REVERSED). */
export async function findReversalOf(tx: Tx, movementId: string): Promise<{ id: string } | undefined> {
  const result = await tx.query<{ id: string }>(
    'SELECT id FROM movements WHERE reverses_movement_id = $1',
    [movementId],
  )
  return result.rows[0]
}

export async function findByIdInTx(tx: Tx, id: string): Promise<MovementRow | undefined> {
  const result = await tx.query<MovementRow>(`${MOVEMENT_SELECT} WHERE m.id = $1`, [id])
  return result.rows[0]
}

/**
 * Creates the permit, or returns undefined when that number is already used in
 * this chamber and year. ON CONFLICT DO NOTHING is what makes the check safe
 * against two phones posting the same number at the same moment.
 */
export async function insertPermit(
  tx: Tx,
  input: {
    warehouseId: string
    permitYear: number
    permitNo: string
    permitPassNo: string | null
    /** Who recorded it, and the permit's own date. Without these a permit
     *  recorded through the submission path was invisible to every report that
     *  counts a storekeeper's work by date. */
    storekeeperUserId?: string
    permitDate?: string
  },
): Promise<{ id: string } | undefined> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO permits
       (warehouse_id, permit_year, permit_no, permit_pass_no, storekeeper_user_id, permit_date,
        direction, status, decided_at, decision_reason)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, (now() AT TIME ZONE 'Africa/Cairo')::date), 'outflow', 'approved',
             now(), 'auto-approved under the carton threshold')
     ON CONFLICT (permit_year, permit_no) DO NOTHING
     RETURNING id`,
    [input.warehouseId, input.permitYear, input.permitNo, input.permitPassNo, input.storekeeperUserId ?? null, input.permitDate ?? null],
  )
  return result.rows[0]
}

/**
 * The movement that already holds this permit number (plan section 6.4: the
 * storekeeper is told which record has it, not just that it is taken).
 */
export async function findPermitHolder(
  tx: Tx,
  input: { warehouseId: string; permitYear: number; permitNo: string },
): Promise<
  | { permitId: string; movementId: string | null; movementDate: string | null; itemCode: string; storekeeper: string }
  | undefined
> {
  const result = await tx.query<{
    permitId: string
    movementId: string | null
    movementDate: string | null
    itemCode: string
    storekeeper: string
  }>(
    `SELECT p.id AS "permitId",
            m.id AS "movementId",
            m.movement_date::text AS "movementDate",
            i.code AS "itemCode",
            u.username AS storekeeper
       FROM permits p
       LEFT JOIN movements m ON m.permit_id = p.id
       LEFT JOIN batches b ON b.id = m.batch_id
       LEFT JOIN items i ON i.id = b.item_id
       LEFT JOIN users u ON u.id = m.storekeeper_user_id
      WHERE p.permit_year = $1 AND p.permit_no = $2
      ORDER BY m.received_at ASC
      LIMIT 1`,
    // warehouseId stays in the signature: the caller has it, and the column is
    // still written on insert as a legacy hint. The permit itself is keyed by
    // number and year (077/078), because one document can span chambers.
    [input.permitYear, input.permitNo],
  )
  return result.rows[0]
}

/**
 * What the ledger's type filter means, one SQL clause per token. A تسوية is two
 * things to the office, وارد and صادر, so the direction comes from the sign of
 * the change; the opening balance is an inflow whose source says so.
 */
const TYPE_CLAUSES: Record<string, string> = {
  inflow: "(m.type = 'inflow' AND m.source <> 'opening_count')",
  opening: "(m.type = 'inflow' AND m.source = 'opening_count')",
  outflow: "m.type = 'outflow'",
  return: "m.type = 'return'",
  adjustment: "m.type = 'adjustment'",
  adjustmentIn: "(m.type = 'adjustment' AND m.qty_delta > 0)",
  adjustmentOut: "(m.type = 'adjustment' AND m.qty_delta < 0)",
  reversal: "m.type = 'reversal'",
}

export type MovementListFilters = {
  warehouseId?: string
  /** A storekeeper's own chambers. An empty list matches nothing, by design. */
  scopeWarehouseIds?: string[]
  itemId?: string
  expiryDate?: string
  batchId?: string
  type?: MovementType
  types?: string[]
  storekeeperId?: string
  destinationId?: string
  from?: string
  to?: string
  permitNo?: string
  limit: number
  /** Rows to skip. The screens ask by page and the service turns it into this. */
  offset?: number
}

/**
 * One page of movements, and how many there are in all.
 *
 * The list used to take only a limit, so a screen could show the newest fifty
 * and say nothing about the rest. The count runs the same filters over the same
 * joins, so "صفحة 2 من 9 · 264 حركة" is the number the rows add up to.
 */
export async function list(filters: MovementListFilters): Promise<{ rows: MovementRow[]; total: number }> {
  const params: unknown[] = []
  const where: string[] = []

  if (filters.warehouseId !== undefined) {
    params.push(filters.warehouseId)
    where.push(`EXISTS (SELECT 1 FROM batches b WHERE b.id = m.batch_id AND b.warehouse_id = $${params.length})`)
  }
  if (filters.scopeWarehouseIds !== undefined) {
    params.push(filters.scopeWarehouseIds)
    where.push(
      `EXISTS (SELECT 1 FROM batches b WHERE b.id = m.batch_id AND b.warehouse_id = ANY($${params.length}::uuid[]))`,
    )
  }
  if (filters.itemId !== undefined) {
    params.push(filters.itemId)
    where.push(`EXISTS (SELECT 1 FROM batches b WHERE b.id = m.batch_id AND b.item_id = $${params.length})`)
  }
  if (filters.expiryDate !== undefined) {
    params.push(filters.expiryDate)
    where.push(`EXISTS (SELECT 1 FROM batches b WHERE b.id = m.batch_id AND b.expiry_date = $${params.length}::date)`)
  }
  if (filters.batchId !== undefined) {
    params.push(filters.batchId)
    where.push(`m.batch_id = $${params.length}`)
  }
  if (filters.types !== undefined && filters.types.length > 0) {
    const clauses = filters.types
      .map((token) => TYPE_CLAUSES[token])
      .filter((clause): clause is string => clause !== undefined)
    if (clauses.length > 0) where.push(`(${clauses.join(' OR ')})`)
  } else if (filters.type !== undefined) {
    where.push(TYPE_CLAUSES[filters.type] ?? `m.type = '${filters.type}'`)
  }
  if (filters.storekeeperId !== undefined) {
    params.push(filters.storekeeperId)
    where.push(`m.storekeeper_user_id = $${params.length}`)
  }
  if (filters.destinationId !== undefined) {
    params.push(filters.destinationId)
    where.push(`m.destination_id = $${params.length}`)
  }
  if (filters.from !== undefined) {
    params.push(filters.from)
    where.push(`m.movement_date >= $${params.length}::date`)
  }
  if (filters.to !== undefined) {
    params.push(filters.to)
    where.push(`m.movement_date <= $${params.length}::date`)
  }
  if (filters.permitNo !== undefined) {
    params.push(filters.permitNo)
    where.push(`p.permit_no = $${params.length}`)
  }

  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const totalRows = await query<{ total: number }>(
    `SELECT count(*)::int AS total
       FROM movements m
       LEFT JOIN permits p ON p.id = m.permit_id
       JOIN users u ON u.id = m.storekeeper_user_id
       ${clause}`,
    params,
  )

  params.push(filters.limit, filters.offset ?? 0)

  const rows = await query<MovementRow>(
    `${MOVEMENT_SELECT}
     ${clause}
     ORDER BY m.movement_date DESC, m.received_at DESC, m.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  )

  return { rows, total: totalRows[0]?.total ?? 0 }
}

export async function forBatch(
  batchId: string,
  limit: number,
  cursor?: { receivedAt: string; id: string } | null,
): Promise<MovementRow[]> {
  // Keyset, not OFFSET: the batch detail has to be able to show every movement,
  // and a page must not shift when a new movement lands between two reads.
  if (cursor === undefined || cursor === null) {
    return query<MovementRow>(
      `${MOVEMENT_SELECT} WHERE m.batch_id = $1 ORDER BY m.received_at DESC, m.id DESC LIMIT $2`,
      [batchId, limit],
    )
  }
  return query<MovementRow>(
    `${MOVEMENT_SELECT}
      WHERE m.batch_id = $1
        AND (m.received_at, m.id) < ($3::timestamptz, $4::uuid)
      ORDER BY m.received_at DESC, m.id DESC
      LIMIT $2`,
    [batchId, limit, cursor.receivedAt, cursor.id],
  )
}

/**
 * The nightly integrity check (plan section 5.8, listing 10). Zero rows means
 * every balance equals the sum of its ledger. The CASE mirrors the CHECK on
 * movements.qty_delta: the two must agree or this check proves nothing.
 */
export async function balanceMismatches(): Promise<
  Array<{ batchId: string; balance: number; ledgerSum: number }>
> {
  return query<{ batchId: string; balance: number; ledgerSum: number }>(
    `SELECT bal.batch_id AS "batchId",
            bal.qty_on_hand AS balance,
            COALESCE(SUM(m.qty_delta), 0)::numeric(14,3) AS "ledgerSum"
       FROM batch_balances bal
       LEFT JOIN movements m ON m.batch_id = bal.batch_id
      GROUP BY bal.batch_id, bal.qty_on_hand
     HAVING bal.qty_on_hand <> COALESCE(SUM(m.qty_delta), 0)`,
  )
}
