/**
 * SQL for the permit document: one header, N lines (migrations 077 and 078).
 *
 * A permit is keyed by its number and year, not by chamber: the chamber lives on
 * the line, because a paper permit crosses chambers. Nothing here filters by
 * permits.warehouse_id, which is only the legacy hint the import wrote.
 */
import { query, queryOne, type Tx } from '../../db/pool.js'

export type Direction = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'
export type PermitStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'conflict'

export type PermitRow = {
  id: string
  permitNo: string
  permitYear: number
  permitDate: string | null
  direction: Direction | null
  status: PermitStatus
  /** The pass number written beside the permit number, when the paper has one. */
  permitPassNo: string | null
  receiverName: string | null
  destinationName: string | null
  storekeeperName: string | null
  notes: string | null
  version: number
  lineCount: number
  qtyTotal: string
  createdAt: string | null
  /** The first line that stopped the permit, when one did. */
  conflictCodes: string[]
  firstLineDate: string | null
  lastLineDate: string | null
  directions: string[]
  storekeepers: string[]
}

export type PermitLineRow = {
  id: string
  position: number
  batchId: string
  qty: string
  lineDate: string | null
  direction: Direction | null
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string | null
  expiryDate: string | null
  conflictCode: string | null
  movementId: string | null
  /** Who recorded the movement this line became, and where it came from. */
  storekeeperName: string | null
  movementSource: 'app' | 'excel_import' | null
}

const PERMIT_SELECT = `
  SELECT p.id,
         p.permit_no AS "permitNo",
         p.permit_pass_no AS "permitPassNo",
         p.permit_year AS "permitYear",
         p.permit_date::text AS "permitDate",
         p.direction,
         p.status,
         p.receiver_name AS "receiverName",
         d.name_ar AS "destinationName",
         u.username AS "storekeeperName",
         p.notes,
         p.version,
         COALESCE(l.line_count, 0) AS "lineCount",
         COALESCE(l.qty_total, '0') AS "qtyTotal",
         p.created_at::text AS "createdAt",
         COALESCE(l.conflict_codes, ARRAY[]::text[]) AS "conflictCodes",
         l.first_date::text AS "firstLineDate",
         l.last_date::text AS "lastLineDate",
         COALESCE(l.directions, ARRAY[]::text[]) AS directions,
         COALESCE(s.storekeepers, ARRAY[]::text[]) AS storekeepers
    FROM permits p
    LEFT JOIN destinations d ON d.id = p.destination_id
    LEFT JOIN users u ON u.id = p.storekeeper_user_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS line_count,
             sum(pl.qty)::text AS qty_total,
             min(COALESCE(pl.line_date, p.permit_date)) AS first_date,
             max(COALESCE(pl.line_date, p.permit_date)) AS last_date,
             array_agg(DISTINCT (COALESCE(pl.direction, p.direction))::text)
               FILTER (WHERE COALESCE(pl.direction, p.direction) IS NOT NULL) AS directions,
             array_agg(pl.conflict_code) FILTER (WHERE pl.conflict_code IS NOT NULL) AS conflict_codes
        FROM permit_lines pl
       WHERE pl.permit_id = p.id
    ) l ON true
    LEFT JOIN LATERAL (
      SELECT array_agg(DISTINCT u2.username) AS storekeepers
        FROM permit_lines pl2
        JOIN movements m ON m.id = pl2.movement_id
        JOIN users u2 ON u2.id = m.storekeeper_user_id
       WHERE pl2.permit_id = p.id
    ) s ON true
`

type ListFilters = {
  status?: PermitStatus
  year?: number
  search?: string
  /** Inclusive bounds on the permit's own date. */
  dateFrom?: string
  dateTo?: string
  direction?: Direction
  /** A storekeeper's own id and chambers: their permits, plus any permit that
   *  carries a line in one of their chambers. */
  storekeeperUserId?: string
  scopeWarehouseIds?: string[]
}

/**
 * The filters, in one place, so the page and its total can never disagree: a
 * total counted from different conditions is a page counter that lies.
 */
function buildWhere(input: ListFilters): { where: string; params: unknown[] } {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.status !== undefined) {
    params.push(input.status)
    conditions.push(`p.status = $${params.length}::permit_status`)
  }
  if (input.year !== undefined) {
    params.push(input.year)
    conditions.push(`p.permit_year = $${params.length}`)
  }
  if (input.dateFrom !== undefined) {
    params.push(input.dateFrom)
    conditions.push(`p.permit_date >= $${params.length}::date`)
  }
  if (input.dateTo !== undefined) {
    params.push(input.dateTo)
    conditions.push(`p.permit_date <= $${params.length}::date`)
  }
  if (input.direction !== undefined) {
    // The column is the movement_type enum, which has no 'reversal': compare the
    // text so a filter can never turn into a cast error.
    params.push(input.direction)
    conditions.push(`p.direction::text = $${params.length}`)
  }
  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    // One box searches both numbers he may be reading off the paper: the permit's
    // own number and the pass number written beside it.
    conditions.push(`(p.permit_no ILIKE $${params.length} OR p.permit_pass_no ILIKE $${params.length})`)
  }

  if (input.scopeWarehouseIds !== undefined) {
    params.push(input.storekeeperUserId ?? null)
    const owner = `$${params.length}`
    params.push(input.scopeWarehouseIds)
    const chambers = `$${params.length}`
    // A permit is attributed to a chamber through its lines, never through a
    // column on the permit. A draft with no lines is still theirs to see, which is
    // why the owner is checked alongside the lines.
    conditions.push(
      `(p.storekeeper_user_id = ${owner}::uuid OR EXISTS (SELECT 1 FROM permit_lines pl JOIN batches b ON b.id = pl.batch_id WHERE pl.permit_id = p.id AND b.warehouse_id = ANY(${chambers}::uuid[])))`,
    )
  }

  return { where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', params }
}

export async function list(input: ListFilters & { limit: number; offset?: number }): Promise<PermitRow[]> {
  const { where, params } = buildWhere(input)
  params.push(input.limit)
  const limit = `$${params.length}`
  params.push(input.offset ?? 0)
  const offset = `$${params.length}`
  return query<PermitRow>(
    `${PERMIT_SELECT} ${where} ORDER BY p.permit_year DESC, p.permit_no DESC LIMIT ${limit} OFFSET ${offset}`,
    params,
  )
}

/** How many permits the same filters match, so a page counter can be true. */
export async function count(input: ListFilters): Promise<number> {
  const { where, params } = buildWhere(input)
  const row = await queryOne<{ n: string }>(`SELECT count(*)::text AS n FROM permits p ${where}`, params)
  return Number(row?.n ?? 0)
}

export async function findById(id: string): Promise<PermitRow | undefined> {
  return queryOne<PermitRow>(`${PERMIT_SELECT} WHERE p.id = $1`, [id])
}

/**
 * The chambers a permit touches, read through its lines, and the storekeeper who
 * drafted it. `permits.warehouse_id` is only the legacy hint the import wrote, so
 * it is never the answer here (see the note at the top of this file).
 */
export async function reachOf(permitId: string): Promise<{ warehouseIds: string[]; storekeeperUserId: string | null }> {
  const row = await queryOne<{ warehouseIds: string[] | null; storekeeperUserId: string | null }>(
    `SELECT ARRAY(SELECT DISTINCT b.warehouse_id FROM permit_lines pl JOIN batches b ON b.id = pl.batch_id WHERE pl.permit_id = $1) AS "warehouseIds",
            (SELECT storekeeper_user_id FROM permits WHERE id = $1) AS "storekeeperUserId"`,
    [permitId],
  )
  return { warehouseIds: row?.warehouseIds ?? [], storekeeperUserId: row?.storekeeperUserId ?? null }
}

const LINES_SELECT = `
  SELECT pl.id,
         pl.position,
         pl.batch_id AS "batchId",
         pl.qty::text AS qty,
         COALESCE(pl.line_date, p.permit_date)::text AS "lineDate",
         COALESCE(pl.direction, p.direction) AS direction,
         pl.chamber_code AS "chamberCode",
         pl.item_code AS "itemCode",
         pl.item_name_ar AS "itemNameAr",
         pl.production_date::text AS "productionDate",
         pl.expiry_date::text AS "expiryDate",
         pl.conflict_code AS "conflictCode",
         pl.movement_id AS "movementId",
         u.username AS "storekeeperName",
         m.source AS "movementSource"
    FROM permit_lines pl
    JOIN permits p ON p.id = pl.permit_id
    LEFT JOIN movements m ON m.id = pl.movement_id
    LEFT JOIN users u ON u.id = m.storekeeper_user_id
   WHERE pl.permit_id = $1
   ORDER BY pl.position
`

/** The permit, locked for the decision that is about to be taken on it. */
export async function lockById(tx: Tx, id: string): Promise<PermitRow | undefined> {
  const rows = await tx.query<PermitRow>(`${PERMIT_SELECT} WHERE p.id = $1 FOR UPDATE OF p`, [id])
  return rows.rows[0]
}

export async function listLinesIn(tx: Tx, permitId: string): Promise<PermitLineRow[]> {
  const rows = await tx.query<PermitLineRow>(LINES_SELECT, [permitId])
  return rows.rows
}

export async function setStatus(
  tx: Tx,
  permitId: string,
  status: PermitStatus,
  decision: { decidedBy: string; reason: string } | null,
): Promise<void> {
  await tx.query(
    `UPDATE permits
        SET status = $2::permit_status,
            decided_by = $3,
            decided_at = CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END,
            decision_reason = $4
      WHERE id = $1`,
    [permitId, status, decision?.decidedBy ?? null, decision?.reason ?? null],
  )
}

export async function setLineConflict(tx: Tx, lineId: string, code: string): Promise<void> {
  await tx.query(`UPDATE permit_lines SET conflict_code = $2 WHERE id = $1`, [lineId, code])
}

export async function markLineMovement(tx: Tx, lineId: string, movementId: string): Promise<void> {
  await tx.query(`UPDATE permit_lines SET movement_id = $2, conflict_code = NULL WHERE id = $1`, [
    lineId,
    movementId,
  ])
}

/**
 * One approved line, one movement. The destination, receiver and storekeeper are
 * read from the permit header inside the statement, so a line can never carry a
 * different header from the document it belongs to.
 */
export async function insertMovementFromLine(
  tx: Tx,
  input: {
    permitId: string
    permitLineId: string
    batchId: string
    type: Direction
    qty: number
    movementDate: string
    fallbackStorekeeperId: string
    deviceId: string
  },
): Promise<string> {
  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO movements
       (batch_id, type, qty, qty_delta, movement_date, permit_id, permit_line_id,
        destination_id, receiver_name, storekeeper_user_id, device_id)
     SELECT $2, $3::movement_type, $4::numeric, CASE WHEN $3 = 'inflow' THEN $4::numeric ELSE -($4::numeric) END,
            $5::date, p.id, $6, p.destination_id, p.receiver_name,
            COALESCE(p.storekeeper_user_id, $7), $8
       FROM permits p
      WHERE p.id = $1
     RETURNING id`,
    [
      input.permitId,
      input.batchId,
      input.type,
      input.qty,
      input.movementDate,
      input.permitLineId,
      input.fallbackStorekeeperId,
      input.deviceId,
    ],
  )
  return inserted.rows[0]!.id
}

export async function listLines(permitId: string): Promise<PermitLineRow[]> {
  return query<PermitLineRow>(
    `SELECT pl.id,
            pl.position,
            pl.batch_id AS "batchId",
            pl.qty::text AS qty,
            COALESCE(pl.line_date, p.permit_date)::text AS "lineDate",
            COALESCE(pl.direction, p.direction) AS direction,
            pl.chamber_code AS "chamberCode",
            pl.item_code AS "itemCode",
            pl.item_name_ar AS "itemNameAr",
            pl.production_date::text AS "productionDate",
            pl.expiry_date::text AS "expiryDate",
            pl.conflict_code AS "conflictCode",
            pl.movement_id AS "movementId"
       FROM permit_lines pl
       JOIN permits p ON p.id = pl.permit_id
      WHERE pl.permit_id = $1
      ORDER BY pl.position`,
    [permitId],
  )
}

/** The batch a line points at, with the labels the line snapshots. */
export async function batchFacts(batchId: string): Promise<
  | {
      id: string
      warehouseId: string
      chamberCode: string
      itemCode: string
      itemNameAr: string
      productionDate: string
      expiryDate: string
    }
  | undefined
> {
  return queryOne(
    `SELECT b.id,
            b.warehouse_id AS "warehouseId",
            w.code AS "chamberCode",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate"
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE b.id = $1`,
    [batchId],
  )
}

export async function insert(
  tx: Tx,
  input: {
    permitYear: number
    permitNo: string
    permitDate: string
    direction: Direction | null
    destinationId: string | null
    receiverName: string | null
    storekeeperUserId: string
    notes: string | null
    warehouseId: string | null
    /** The phone's idempotency key, when the permit was sent from the floor. */
    clientUuid?: string | null
  },
): Promise<{ id: string } | undefined> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO permits
       (permit_year, permit_no, permit_date, direction, destination_id, receiver_name,
        storekeeper_user_id, notes, status, warehouse_id, client_uuid)
     VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, 'draft', $9, $10)
     ON CONFLICT (permit_year, permit_no) DO NOTHING
     RETURNING id`,
    [
      input.permitYear,
      input.permitNo,
      input.permitDate,
      input.direction,
      input.destinationId,
      input.receiverName,
      input.storekeeperUserId,
      input.notes,
      input.warehouseId,
      input.clientUuid ?? null,
    ],
  )
  return result.rows[0]
}

/** The permit a phone already sent, found by the uuid it sent it under. */
export async function findByClientUuid(
  tx: Tx,
  clientUuid: string,
): Promise<{ id: string; status: PermitStatus } | undefined> {
  const result = await tx.query<{ id: string; status: PermitStatus }>(
    `SELECT id, status FROM permits WHERE client_uuid = $1`,
    [clientUuid],
  )
  return result.rows[0]
}

/** What each line of a permit wrote, for a replay that must not write again. */
export async function lineMovementIds(tx: Tx, permitId: string): Promise<string[]> {
  const result = await tx.query<{ movement_id: string }>(
    `SELECT movement_id FROM permit_lines WHERE permit_id = $1 AND movement_id IS NOT NULL ORDER BY position`,
    [permitId],
  )
  return result.rows.map((row) => row.movement_id)
}

export async function findHolder(
  permitYear: number,
  permitNo: string,
): Promise<{ id: string; status: PermitStatus } | undefined> {
  return queryOne<{ id: string; status: PermitStatus }>(
    `SELECT id, status FROM permits WHERE permit_year = $1 AND permit_no = $2`,
    [permitYear, permitNo],
  )
}

export async function nextPosition(permitId: string): Promise<number> {
  const row = await queryOne<{ next: number }>(
    `SELECT COALESCE(max(position), 0) + 1 AS next FROM permit_lines WHERE permit_id = $1`,
    [permitId],
  )
  return row?.next ?? 1
}

/** The batch's balance now. A line is checked against it, not against a guess. */
export async function batchBalance(batchId: string): Promise<number> {
  const row = await queryOne<{ qty: string }>(
    'SELECT COALESCE(qty_on_hand, 0)::text AS qty FROM batch_balances WHERE batch_id = $1',
    [batchId],
  )
  return Number(row?.qty ?? 0)
}

/**
 * What this draft has already put on one batch.
 *
 * A draft's lines are not stock yet, so the balance does not know about them. A
 * second line on the same batch has to see the first one, or the form offers the
 * whole balance twice and the permit posts a batch below zero.
 */
export async function sumLinesOnBatch(permitId: string, batchId: string): Promise<number> {
  const row = await queryOne<{ qty: string }>(
    'SELECT COALESCE(SUM(qty), 0)::text AS qty FROM permit_lines WHERE permit_id = $1 AND batch_id = $2',
    [permitId, batchId],
  )
  return Number(row?.qty ?? 0)
}

export async function insertLine(
  tx: Tx,
  input: {
    permitId: string
    batchId: string
    qty: number
    position: number
    lineDate: string
    direction: Direction
    chamberCode: string
    itemCode: string
    itemNameAr: string
    productionDate: string | null
    expiryDate: string | null
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO permit_lines
       (permit_id, batch_id, qty, position, line_date, direction, chamber_code,
        item_code, item_name_ar, production_date, expiry_date)
     VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, $10::date, $11::date)
     RETURNING id`,
    [
      input.permitId,
      input.batchId,
      input.qty,
      input.position,
      input.lineDate,
      input.direction,
      input.chamberCode,
      input.itemCode,
      input.itemNameAr,
      input.productionDate,
      input.expiryDate,
    ],
  )
  return result.rows[0]!
}

/** One line as it stands, read before it is deleted so the audit keeps what went. */
export async function findLine(
  permitId: string,
  lineId: string,
): Promise<
  | {
      id: string
      position: number
      batchId: string
      qty: string
      itemCode: string
      chamberCode: string
      movementId: string | null
    }
  | undefined
> {
  return queryOne(
    `SELECT id,
            position,
            batch_id AS "batchId",
            qty::text AS qty,
            item_code AS "itemCode",
            chamber_code AS "chamberCode",
            movement_id AS "movementId"
       FROM permit_lines
      WHERE id = $1 AND permit_id = $2`,
    [lineId, permitId],
  )
}

/**
 * A draft line goes away for real.
 *
 * Nothing downstream has seen it yet: a line becomes stock only when the permit
 * is decided, so the row is deleted rather than flagged. A line that already
 * carries a movement is refused by the service and never reaches here.
 */
export async function deleteLine(tx: Tx, permitId: string, lineId: string): Promise<void> {
  await tx.query(`DELETE FROM permit_lines WHERE id = $1 AND permit_id = $2`, [lineId, permitId])
}

/** Every line added while the permit is open bumps its version (migration 077). */
export async function bumpVersion(tx: Tx, permitId: string): Promise<void> {
  await tx.query(`UPDATE permits SET version = version + 1 WHERE id = $1`, [permitId])
}
