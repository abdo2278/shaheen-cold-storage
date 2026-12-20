/**
 * SQL for the permit document: one header, N lines (migrations 077 and 078).
 *
 * A permit is keyed by its number and year, not by chamber: the chamber lives on
 * the line, because a paper permit crosses chambers. Nothing here filters by
 * permits.warehouse_id, which is only the legacy hint the import wrote.
 */
import { query, queryOne, type Tx } from '../../db/pool.js'

export type Direction = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'
/** Where a permit came from: a dispatch, or a document the system issues itself. */
export type PermitOrigin = 'dispatch' | 'manual' | 'opening' | 'import' | 'return' | 'reversal'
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
  /** The destination row the header names, so an edit can start from it. */
  destinationId: string | null
  destinationName: string | null
  storekeeperName: string | null
  /** Who opened it: the draft belongs to him until it is decided. */
  storekeeperUserId: string | null
  notes: string | null
  /** Why a rejected permit was rejected, who decided and when. Kept on the permit itself. */
  decisionReason: string | null
  decidedAt: string | null
  decidedByName: string | null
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
  /**
   * How much of this permit was undone after it was approved.
   *
   * A permit has no status of its own for "reversed": the ledger already holds
   * the truth (each line's movement is either reversed or it is not), so the
   * answer is read from it instead of stored a second time and left to drift.
   */
  reversedLines: number
  reversedAt: string | null
  reversedBy: string | null
  reversalReason: string | null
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
         /* Nothing is a draft once the ledger has it. The old submission path
            left the column at its default on permits whose movements posted. */
         CASE
           WHEN p.status = 'draft' AND EXISTS (SELECT 1 FROM movements m WHERE m.permit_id = p.id)
             THEN 'approved'::permit_status
           ELSE p.status
         END AS status,
         p.receiver_name AS "receiverName",
         p.destination_id::text AS "destinationId",
         d.name_ar AS "destinationName",
         u.username AS "storekeeperName",
         p.storekeeper_user_id AS "storekeeperUserId",
         p.notes,
         p.decision_reason AS "decisionReason",
         p.decided_at::text AS "decidedAt",
         du.username AS "decidedByName",
         p.version,
         COALESCE(l.line_count, 0) AS "lineCount",
         COALESCE(l.qty_total, '0') AS "qtyTotal",
         p.created_at::text AS "createdAt",
         COALESCE(l.conflict_codes, ARRAY[]::text[]) AS "conflictCodes",
         l.first_date::text AS "firstLineDate",
         l.last_date::text AS "lastLineDate",
         COALESCE(l.directions, ARRAY[]::text[]) AS directions,
         COALESCE(s.storekeepers, ARRAY[]::text[]) AS storekeepers,
         COALESCE(rv.reversed_lines, 0) AS "reversedLines",
         rv.reversed_at AS "reversedAt",
         rv.reversed_by AS "reversedBy",
         rv.reversal_reason AS "reversalReason"
    FROM permits p
    LEFT JOIN destinations d ON d.id = p.destination_id
    LEFT JOIN users u ON u.id = p.storekeeper_user_id
    LEFT JOIN users du ON du.id = p.decided_by
    /* A permit's contents come from its lines, and from the ledger for a permit
       whose lines were never written: the submission path posts movements
       against a bare permit, and reading only permit_lines made those permits
       look empty. A movement already attached to a line is not counted twice. */
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS line_count,
             sum(x.qty)::text AS qty_total,
             min(x.d) AS first_date,
             max(x.d) AS last_date,
             array_agg(DISTINCT x.dir) FILTER (WHERE x.dir IS NOT NULL) AS directions,
             array_agg(x.conflict_code) FILTER (WHERE x.conflict_code IS NOT NULL) AS conflict_codes
        FROM (
          SELECT pl.qty,
                 COALESCE(pl.line_date, p.permit_date) AS d,
                 COALESCE(pl.direction, p.direction)::text AS dir,
                 pl.conflict_code
            FROM permit_lines pl
           WHERE pl.permit_id = p.id
          UNION ALL
          SELECT m.qty, m.movement_date AS d, m.type::text AS dir, NULL::text AS conflict_code
            FROM movements m
           WHERE m.permit_id = p.id
             /* A reversal points at the permit it undoes, so it carries the same
                permit_id. It is not a line: counting it made an undone permit read
                as twice its lines with twice its quantity. */
             AND m.reverses_movement_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM permit_lines pl2 WHERE pl2.movement_id = m.id)
        ) x
    ) l ON true
    LEFT JOIN LATERAL (
      SELECT array_agg(DISTINCT u2.username) AS storekeepers
        FROM permit_lines pl2
        JOIN movements m ON m.id = pl2.movement_id
        JOIN users u2 ON u2.id = m.storekeeper_user_id
       WHERE pl2.permit_id = p.id
    ) s ON true
    /* What was undone, read from the ledger: a line's movement either has a
       reversal pointing at it or it does not. The newest one names who did it
       and why, which is what the permit's page says. */
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS reversed_lines,
             max(r.received_at)::text AS reversed_at,
             (array_agg(u3.username ORDER BY r.received_at DESC))[1] AS reversed_by,
             (array_agg(r.reason ORDER BY r.received_at DESC))[1] AS reversal_reason
        FROM permit_lines pl3
        JOIN movements m3 ON m3.id = pl3.movement_id
        JOIN movements r ON r.reverses_movement_id = m3.id
        LEFT JOIN users u3 ON u3.id = r.storekeeper_user_id
       WHERE pl3.permit_id = p.id
    ) rv ON true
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
    `${PERMIT_SELECT} ${where} ORDER BY p.permit_year DESC, NULLIF(regexp_replace(p.permit_no, '[^0-9]', '', 'g'), '')::numeric DESC NULLS LAST, p.permit_no DESC LIMIT ${limit} OFFSET ${offset}`,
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

/** One line of a queued permit, with the balance of its own batch. */
export type QueueLine = {
  lineId: string
  itemCode: string
  itemName: string
  chamberCode: string
  qty: number
  batchId: string
  /** That batch's balance right now (batch_balances.qty_on_hand). */
  batchQty: number
}

/** What each permit in a list holds: its chambers, its items, and every line with
 *  the balance of the batch it draws from, so the queue can show a decision per
 *  line instead of one figure for the whole document. One query for the queue. */
export async function queueContents(
  permitIds: string[],
): Promise<
  Map<string, { chamberCodes: string[]; itemCodes: string[]; itemNames: string[]; availableQty: number; lines: QueueLine[] }>
> {
  const out = new Map<
    string,
    { chamberCodes: string[]; itemCodes: string[]; itemNames: string[]; availableQty: number; lines: QueueLine[] }
  >()
  if (permitIds.length === 0) return out
  const rows = await query<{
    permitId: string
    chamberCodes: string[]
    itemCodes: string[]
    itemNames: string[]
    availableQty: number
    lines: QueueLine[]
  }>(
    `SELECT pl.permit_id AS "permitId",
            array_agg(DISTINCT pl.chamber_code) AS "chamberCodes",
            array_agg(DISTINCT pl.item_code) AS "itemCodes",
            array_agg(DISTINCT pl.item_name_ar) AS "itemNames",
            coalesce(min(bb.qty_on_hand), 0)::float8 AS "availableQty",
            json_agg(
              json_build_object(
                'lineId', pl.id,
                'itemCode', pl.item_code,
                'itemName', pl.item_name_ar,
                'chamberCode', pl.chamber_code,
                'qty', pl.qty::float8,
                'batchId', pl.batch_id,
                'batchQty', coalesce(bb.qty_on_hand, 0)::float8
              ) ORDER BY pl.position
            ) AS "lines"
       FROM permit_lines pl
       LEFT JOIN batch_balances bb ON bb.batch_id = pl.batch_id
      WHERE pl.permit_id = ANY($1::uuid[])
      GROUP BY pl.permit_id`,
    [permitIds],
  )
  for (const row of rows) out.set(row.permitId, row)
  return out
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

/** The permit's own note. Not part of the document's figures, so no version bump. */
export async function setNote(tx: Tx, permitId: string, note: string | null): Promise<void> {
  await tx.query(`UPDATE permits SET notes = $2 WHERE id = $1`, [permitId, note])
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

/**
 * The next number in a year's series.
 *
 * One place hands out numbers, so two paths can never hand out the same one.
 * It reads the highest number already in that year inside the caller's
 * transaction, and the unique index on (permit_year, permit_no) is the guard
 * behind it: a number typed from paper still goes through insert() and its
 * conflict, this is for the documents nobody types.
 */
export async function nextPermitNumber(tx: Tx, year: number): Promise<string> {
  // The read and the insert have to be one act. Two posts that both compute
  // MAX+1 hand out the same number, and the unique index then kills one of them
  // as a 500 instead of giving it the next number. This takes a lock on the year
  // for the rest of the transaction, so the second caller reads after the first
  // one's number is written. Typed numbers still go through insert() and its
  // conflict; this is only the documents nobody types.
  await tx.query(`SELECT pg_advisory_xact_lock(hashtext('permit-number'), $1::int)`, [year])
  const result = await tx.query<{ next: string }>(
    `SELECT COALESCE(MAX(NULLIF(regexp_replace(permit_no, '[^0-9]', '', 'g'), '')::bigint), 0) + 1 AS next
       FROM permits
      WHERE permit_year = $1`,
    [year],
  )
  return String(result.rows[0]?.next ?? '1')
}

/**
 * A permit that is issued rather than drafted: a manual movement, an opening
 * balance, a return, a reversal or an imported operation.
 *
 * It is `approved` on creation because nobody else decides it: the person who
 * recorded the movement is the one who issued the document, and the ledger row
 * it belongs to is written in the same transaction.
 */
export async function insertIssued(
  tx: Tx,
  input: {
    permitYear: number
    permitNo: string
    permitDate: string
    direction: Direction
    origin: PermitOrigin
    storekeeperUserId: string
    notes: string | null
    warehouseId: string | null
  },
): Promise<string> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO permits
       (permit_year, permit_no, permit_date, direction, storekeeper_user_id, notes,
        status, warehouse_id, origin, decided_by, decided_at)
     VALUES ($1, $2, $3::date, $4, $5, $6, 'approved', $7, $8, $5, now())
     RETURNING id`,
    [
      input.permitYear,
      input.permitNo,
      input.permitDate,
      input.direction,
      input.storekeeperUserId,
      input.notes,
      input.warehouseId,
      input.origin,
    ],
  )
  return result.rows[0]!.id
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

/**
 * The batch facts a line needs, read inside the transaction that writes the line.
 *
 * addLine holds the permit's row lock while it writes, so everything it reads has
 * to come through the same connection: a fact read on the pool can be a version
 * of the world the transaction is not looking at.
 */
export async function batchFactsIn(tx: Tx, batchId: string) {
  const result = await tx.query<{
    id: string
    warehouseId: string
    chamberCode: string
    itemCode: string
    itemNameAr: string
    productionDate: string
    expiryDate: string
  }>(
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
  return result.rows[0]
}

/** The next position, read on the connection that holds the permit's lock. */
export async function nextPositionIn(tx: Tx, permitId: string): Promise<number> {
  const row = await tx.query<{ next: number }>(
    `SELECT COALESCE(max(position), 0) + 1 AS next FROM permit_lines WHERE permit_id = $1`,
    [permitId],
  )
  return row.rows[0]?.next ?? 1
}

/** One line, read inside the transaction that is about to delete it. */
export async function findLineIn(tx: Tx, permitId: string, lineId: string) {
  const row = await tx.query<{
    id: string
    position: number
    batchId: string
    qty: string
    itemCode: string
    chamberCode: string
    movementId: string | null
  }>(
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
  return row.rows[0]
}

/** The chambers a permit's lines come from, inside the decision's transaction. */
export async function lineWarehouseIdsIn(tx: Tx, permitId: string): Promise<string[]> {
  const rows = await tx.query<{ warehouseId: string }>(
    `SELECT DISTINCT b.warehouse_id AS "warehouseId"
       FROM permit_lines pl
       JOIN batches b ON b.id = pl.batch_id
      WHERE pl.permit_id = $1`,
    [permitId],
  )
  return rows.rows.map((row) => row.warehouseId)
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

/**
 * The permit's own header, corrected while the document is still open.
 *
 * This is the one place a permit row is updated, and it exists because the
 * number on the paper is the truth: a mistyped number must be fixable without
 * throwing the document away and starting again (owner, 2026-12-11).
 */
export async function updateHeader(
  tx: Tx,
  id: string,
  input: {
    permitYear: number
    permitNo: string
    permitDate: string
    destinationId: string | null
    receiverName: string | null
  },
): Promise<void> {
  await tx.query(
    `UPDATE permits
        SET permit_year = $2,
            permit_no = $3,
            permit_date = $4::date,
            destination_id = $5,
            receiver_name = $6,
            version = version + 1
      WHERE id = $1`,
    [id, input.permitYear, input.permitNo, input.permitDate, input.destinationId, input.receiverName],
  )
}

/**
 * The holder of a permit number, when it is a different permit than this one.
 *
 * A number is one document per year (migration 078), so a correction that lands
 * on a number another permit already holds is refused with the same 409 the
 * create path gives.
 */
export async function findHolderExcept(
  permitYear: number,
  permitNo: string,
  excludeId: string,
): Promise<{ id: string; status: PermitStatus } | undefined> {
  return queryOne<{ id: string; status: PermitStatus }>(
    `SELECT id, status FROM permits WHERE permit_year = $1 AND permit_no = $2 AND id <> $3`,
    [permitYear, permitNo, excludeId],
  )
}

/**
 * Lines dated on the permit's own day move with the header when its date is
 * corrected.
 *
 * A permit has one day, and a line added through the app takes it. An imported
 * permit may hold lines on other days (eleven did), and those are not the
 * header's day: they keep their own date, because that is when the stock moved.
 */
export async function shiftLineDates(
  tx: Tx,
  permitId: string,
  fromDate: string | null,
  toDate: string,
): Promise<number> {
  if (fromDate === null) return 0
  const result = await tx.query(
    `UPDATE permit_lines SET line_date = $3::date WHERE permit_id = $1 AND line_date = $2::date`,
    [permitId, fromDate, toDate],
  )
  return result.rowCount ?? 0
}

/**
 * The earliest line that keeps its own day, for the rule that a line is never
 * dated before its permit.
 */
export async function earliestOtherLineDate(
  tx: Tx,
  permitId: string,
  headerDate: string | null,
): Promise<string | null> {
  const result = await tx.query<{ earliest: string | null }>(
    `SELECT min(line_date)::text AS earliest
       FROM permit_lines
      WHERE permit_id = $1
        AND line_date IS NOT NULL
        AND line_date IS DISTINCT FROM $2::date`,
    [permitId, headerDate],
  )
  return result.rows[0]?.earliest ?? null
}

/** How many movements this permit wrote. A draft has none; that is what makes it deletable. */
export async function postedMovementCount(tx: Tx, permitId: string): Promise<number> {
  const result = await tx.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM movements WHERE permit_id = $1`,
    [permitId],
  )
  return Number(result.rows[0]?.n ?? 0)
}

/**
 * A permit that never reached the ledger goes away for real.
 *
 * Its lines go with it (permit_lines cascades). The document itself is kept in
 * the audit log, with its header and every line, so the number it held and the
 * reason it was removed are still answerable.
 */
/**
 * The files behind a permit's scans, read before the rows that name them go.
 *
 * A permit that never reached the ledger can be deleted; its paper goes with it,
 * because an attachments row pointing at a permit that is gone would fail the
 * foreign key, and a file nobody names is a file nobody can find again.
 */
export async function listScanPaths(tx: Tx, permitId: string): Promise<string[]> {
  const rows = await tx.query<{ relativePath: string }>(
    `SELECT relative_path AS "relativePath" FROM attachments WHERE permit_id = $1`,
    [permitId],
  )
  return rows.rows.map((row) => row.relativePath)
}

export async function deleteScans(tx: Tx, permitId: string): Promise<number> {
  const result = await tx.query(`DELETE FROM attachments WHERE permit_id = $1`, [permitId])
  return result.rowCount ?? 0
}

export async function deletePermit(tx: Tx, permitId: string): Promise<void> {
  await tx.query(`DELETE FROM permits WHERE id = $1`, [permitId])
}
