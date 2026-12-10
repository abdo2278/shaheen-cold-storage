/**
 * SQL for batches (plan section 7.9).
 *
 * Every read joins the chamber and the item, because the phone shows a code and
 * a name, never a uuid. Date columns are cast to ::text so the API answers
 * YYYY-MM-DD (the same rule as Phase 1, see README).
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'
import type { ExpiryBand } from '../../lib/expiry.js'

export type BatchRow = {
  id: string
  warehouseId: string
  warehouseCode: string
  warehouseNameAr: string
  itemId: string
  itemCode: string
  itemNameAr: string
  itemNameEn: string | null
  productionDate: string
  createdAt: string
  expiryDate: string
  shelfLifeMonths: number
  shelfLifeVersionId: string | null
  qtyOnHand: number
  rowVersion: number
  band: ExpiryBand
}

export type ListFilters = {
  warehouseId?: string
  /** A storekeeper's own chambers. An empty list matches nothing, by design. */
  scopeWarehouseIds?: string[]
  itemId?: string
  hasStock?: boolean
  /** Exact expiry date, the batch the storekeeper picked off a label. */
  expiryDate?: string
  expiryBefore?: string
  band?: ExpiryBand
  limit: number
  cursor?: string | null
  /** Rows to skip. The screens ask by page and the service turns it into this. */
  offset?: number
  /** Creation order by default; the expiry report asks for expiry explicitly. */
  orderBy?: BatchOrder
}

const BATCH_SELECT = (bandExpression: string) => `
  SELECT b.id,
         b.warehouse_id AS "warehouseId",
         w.code AS "warehouseCode",
         w.name_ar AS "warehouseNameAr",
         b.item_id AS "itemId",
         i.code AS "itemCode",
         i.name_ar AS "itemNameAr",
         i.name_en AS "itemNameEn",
         b.production_date::text AS "productionDate",
         b.created_at::text AS "createdAt",
         b.expiry_date::text AS "expiryDate",
         b.shelf_life_months_at_creation AS "shelfLifeMonths",
         b.shelf_life_version_id AS "shelfLifeVersionId",
         COALESCE(bal.qty_on_hand, 0) AS "qtyOnHand",
         COALESCE(bal.row_version, 0) AS "rowVersion",
         ${bandExpression} AS "band"
    FROM batches b
    JOIN warehouses w ON w.id = b.warehouse_id
    JOIN items i ON i.id = b.item_id
    LEFT JOIN batch_balances bal ON bal.batch_id = b.id
`

/**
 * Keyset pagination, tagged with the order it belongs to.
 *
 * The default order is creation order (newest first). The user's rule for this
 * system is that a batch is its own unit and nothing orders or allocates by age,
 * so expiry order is never the default; the expiry report asks for it explicitly
 * with orderBy=expiry, because there the whole point is to look at dates.
 *
 * The tag means a cursor from one order cannot be replayed against the other: the
 * caller gets the first page of the order it asked for instead of a wrong page.
 */
export type BatchOrder = 'created' | 'expiry'

export function encodeBatchCursor(row: { expiryDate: string; createdAt: string; id: string }, order: BatchOrder): string {
  const key = order === 'created' ? row.createdAt : row.expiryDate
  return Buffer.from(`${order}|${key}|${row.id}`, 'utf8').toString('base64url')
}

export function decodeBatchCursor(raw: string): { order: BatchOrder; key: string; id: string } {
  const [order, key, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|')
  return {
    order: order === 'expiry' ? 'expiry' : 'created',
    key: key ?? '',
    id: id ?? '',
  }
}

/** A page marker for one batch's movements: newest first, by arrival then id. */
export function encodeMovementCursor(row: { receivedAt: string | Date; id: string }): string {
  // pg hands back a Date for a timestamptz, and a Date's own toString carries a
  // timezone name in parentheses that no parser should have to read. ISO is the
  // one form both ends agree on.
  const received = row.receivedAt instanceof Date ? row.receivedAt.toISOString() : String(row.receivedAt)
  return Buffer.from(`${received}|${row.id}`, 'utf8').toString('base64url')
}

export function decodeMovementCursor(raw: string): { receivedAt: string; id: string } {
  const [receivedAt, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|')
  return { receivedAt: receivedAt ?? '', id: id ?? '' }
}

export async function list(bandExpression: string, filters: ListFilters): Promise<BatchRow[]> {
  const params: unknown[] = []
  const where: string[] = []

  if (filters.warehouseId !== undefined) {
    params.push(filters.warehouseId)
    where.push(`b.warehouse_id = $${params.length}`)
  }
  if (filters.scopeWarehouseIds !== undefined) {
    params.push(filters.scopeWarehouseIds)
    where.push(`b.warehouse_id = ANY($${params.length}::uuid[])`)
  }
  if (filters.itemId !== undefined) {
    params.push(filters.itemId)
    where.push(`b.item_id = $${params.length}`)
  }
  if (filters.hasStock === true) {
    where.push('COALESCE(bal.qty_on_hand, 0) > 0')
  }
  if (filters.expiryDate !== undefined) {
    params.push(filters.expiryDate)
    where.push(`b.expiry_date = $${params.length}::date`)
  }
  if (filters.expiryBefore !== undefined) {
    params.push(filters.expiryBefore)
    where.push(`b.expiry_date < $${params.length}::date`)
  }
  // The band is decided by the same CASE the row reports, and it is filtered in
  // SQL: filtering a page in JavaScript hides matches that sit past the window,
  // which is how a storekeeper concludes a batch does not exist.
  if (filters.band !== undefined) {
    params.push(filters.band)
    where.push(`(${bandExpression}) = $${params.length}`)
  }
  const order: BatchOrder = filters.orderBy ?? 'created'
  if (filters.cursor !== undefined && filters.cursor !== null) {
    const cursor = decodeBatchCursor(filters.cursor)
    if (cursor.order === order) {
      params.push(cursor.key, cursor.id)
      where.push(
        order === 'created'
          ? `(b.created_at, b.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`
          : `(b.expiry_date, b.id) > ($${params.length - 1}::date, $${params.length}::uuid)`,
      )
    }
  }

  const orderBy =
    order === 'created' ? 'ORDER BY b.created_at DESC, b.id DESC' : 'ORDER BY b.expiry_date ASC, b.id ASC'
  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const offset = filters.offset ?? 0

  params.push(filters.limit, offset)

  const rows = await query<BatchRow>(
    `${BATCH_SELECT(bandExpression)}
     ${clause}
     ${orderBy}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  )

  return rows
}

/**
 * How many batches the same filters match, for the page line on the screens.
 *
 * A cursor list cannot answer this, which is why the list moved to pages: a
 * storekeeper reading "صفحة 2 من 9" needs the 9 to be the number of rows his
 * filters actually match, not the size of the page he happens to hold.
 */
export async function count(bandExpression: string, filters: ListFilters): Promise<number> {
  const params: unknown[] = []
  const where: string[] = []

  if (filters.warehouseId !== undefined) {
    params.push(filters.warehouseId)
    where.push(`b.warehouse_id = $${params.length}`)
  }
  if (filters.scopeWarehouseIds !== undefined) {
    params.push(filters.scopeWarehouseIds)
    where.push(`b.warehouse_id = ANY($${params.length}::uuid[])`)
  }
  if (filters.itemId !== undefined) {
    params.push(filters.itemId)
    where.push(`b.item_id = $${params.length}`)
  }
  if (filters.hasStock === true) {
    where.push('COALESCE(bal.qty_on_hand, 0) > 0')
  }
  if (filters.expiryDate !== undefined) {
    params.push(filters.expiryDate)
    where.push(`b.expiry_date = $${params.length}::date`)
  }
  if (filters.expiryBefore !== undefined) {
    params.push(filters.expiryBefore)
    where.push(`b.expiry_date < $${params.length}::date`)
  }
  if (filters.band !== undefined) {
    params.push(filters.band)
    where.push(`(${bandExpression}) = $${params.length}`)
  }

  const rows = await query<{ total: number }>(
    `SELECT count(*)::int AS total
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       LEFT JOIN batch_balances bal ON bal.batch_id = b.id
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}`,
    params,
  )
  return rows[0]?.total ?? 0
}

export async function findById(id: string, bandExpression: string): Promise<BatchRow | undefined> {
  return queryOne<BatchRow>(`${BATCH_SELECT(bandExpression)} WHERE b.id = $1`, [id])
}

export async function findByTriple(
  warehouseId: string,
  itemId: string,
  productionDate: string,
): Promise<{ id: string } | undefined> {
  return queryOne<{ id: string }>(
    `SELECT id FROM batches
      WHERE warehouse_id = $1 AND item_id = $2 AND production_date = $3::date`,
    [warehouseId, itemId, productionDate],
  )
}

/** The shelf-life version in force on the production date, if any. */
export async function findShelfLifeForDate(
  itemId: string,
  productionDate: string,
): Promise<{ versionId: string; months: number } | undefined> {
  return queryOne<{ versionId: string; months: number }>(
    `SELECT id AS "versionId", months
       FROM item_shelf_life
      WHERE item_id = $1 AND effective_from <= $2::date
      ORDER BY effective_from DESC
      LIMIT 1`,
    [itemId, productionDate],
  )
}

export async function insert(
  tx: Tx,
  input: {
    warehouseId: string
    itemId: string
    productionDate: string
    shelfLifeMonths: number
    shelfLifeVersionId: string | null
    createdBy: string
  },
): Promise<{ id: string; expiryDate: string }> {
  const result = await tx.query<{ id: string; expiryDate: string }>(
    `INSERT INTO batches
       (warehouse_id, item_id, production_date, expiry_date,
        shelf_life_months_at_creation, shelf_life_version_id, created_by)
     VALUES ($1, $2, $3::date,
             ($3::date + make_interval(months => $4::int))::date,
             $4::int, $5, $6)
     RETURNING id, expiry_date::text AS "expiryDate"`,
    [
      input.warehouseId,
      input.itemId,
      input.productionDate,
      input.shelfLifeMonths,
      input.shelfLifeVersionId,
      input.createdBy,
    ],
  )
  return result.rows[0]!
}

/** The balance row is created with the batch, at zero. */
export async function insertBalance(tx: Tx, batchId: string): Promise<void> {
  await tx.query('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 0)', [batchId])
    }

/** The batch row, locked for the correction that is about to be written. */
export async function lockBatch(
  tx: Tx,
  id: string,
): Promise<
  | {
      id: string
      warehouseId: string
      itemId: string
      productionDate: string
      expiryDate: string
      shelfLifeMonths: number
      shelfLifeVersionId: string | null
    }
  | undefined
> {
  const result = await tx.query(
    `SELECT id,
            warehouse_id AS "warehouseId",
            item_id AS "itemId",
            production_date::text AS "productionDate",
            expiry_date::text AS "expiryDate",
            shelf_life_months_at_creation AS "shelfLifeMonths",
            shelf_life_version_id AS "shelfLifeVersionId"
       FROM batches
      WHERE id = $1
      FOR UPDATE`,
    [id],
  )
  return result.rows[0]
}

/**
 * The batch that already holds this chamber, item and production date, when it is
 * not the one being corrected. One item made on one day in one chamber is one
 * batch, so a correction cannot land on another batch's key.
 */
export async function findTripleExcept(
  warehouseId: string,
  itemId: string,
  productionDate: string,
  excludeId: string,
): Promise<{ id: string } | undefined> {
  return queryOne<{ id: string }>(
    `SELECT id FROM batches
      WHERE warehouse_id = $1 AND item_id = $2 AND production_date = $3::date AND id <> $4`,
    [warehouseId, itemId, productionDate, excludeId],
  )
}

/**
 * The expiry a production date gives under a shelf life, computed in the
 * database so it is the same arithmetic the receiving form uses. Doing it in
 * JavaScript would put a month-end batch a day out.
 */
export async function expiryOf(productionDate: string, months: number): Promise<string> {
  const row = await queryOne<{ expiryDate: string }>(
    `SELECT ($1::date + make_interval(months => $2::int))::date::text AS "expiryDate"`,
    [productionDate, months],
  )
  return row!.expiryDate
}

/**
 * The correction itself. The ledger is not touched: no quantity, no movement, no
 * balance moves, because the cartons in the chamber did not change, only what the
 * label on them says.
 */
export async function correctBatch(
  tx: Tx,
  id: string,
  input: {
    warehouseId: string
    productionDate: string
    expiryDate: string
    shelfLifeMonths: number
    shelfLifeVersionId: string | null
  },
): Promise<void> {
  await tx.query(
    `UPDATE batches
        SET warehouse_id = $2,
            production_date = $3::date,
            expiry_date = $4::date,
            shelf_life_months_at_creation = $5,
            shelf_life_version_id = $6
      WHERE id = $1`,
    [id, input.warehouseId, input.productionDate, input.expiryDate, input.shelfLifeMonths, input.shelfLifeVersionId],
  )
}
