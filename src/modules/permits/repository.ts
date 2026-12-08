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
  receiverName: string | null
  destinationName: string | null
  storekeeperName: string | null
  notes: string | null
  version: number
  lineCount: number
  qtyTotal: string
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
}

const PERMIT_SELECT = `
  SELECT p.id,
         p.permit_no AS "permitNo",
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
               FILTER (WHERE COALESCE(pl.direction, p.direction) IS NOT NULL) AS directions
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

export async function list(input: {
  status?: PermitStatus
  year?: number
  search?: string
  limit: number
}): Promise<PermitRow[]> {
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
  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    conditions.push(`p.permit_no ILIKE $${params.length}`)
  }

  params.push(input.limit)
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  return query<PermitRow>(
    `${PERMIT_SELECT} ${where} ORDER BY p.permit_year DESC, p.permit_no DESC LIMIT $${params.length}`,
    params,
  )
}

export async function findById(id: string): Promise<PermitRow | undefined> {
  return queryOne<PermitRow>(`${PERMIT_SELECT} WHERE p.id = $1`, [id])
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
  },
): Promise<{ id: string } | undefined> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO permits
       (permit_year, permit_no, permit_date, direction, destination_id, receiver_name,
        storekeeper_user_id, notes, status, warehouse_id)
     VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, 'draft', $9)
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
    ],
  )
  return result.rows[0]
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

/** Every line added while the permit is open bumps its version (migration 077). */
export async function bumpVersion(tx: Tx, permitId: string): Promise<void> {
  await tx.query(`UPDATE permits SET version = version + 1 WHERE id = $1`, [permitId])
}
