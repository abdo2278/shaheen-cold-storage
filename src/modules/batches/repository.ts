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
  expiryDate: string
  shelfLifeMonths: number
  shelfLifeVersionId: string | null
  qtyOnHand: number
  rowVersion: number
  band: ExpiryBand
}

export type ListFilters = {
  warehouseId?: string
  itemId?: string
  hasStock?: boolean
  expiryBefore?: string
  band?: ExpiryBand
  limit: number
  cursor?: string | null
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
 * Keyset pagination on (expiry_date, id). The default sort is expiry ascending,
 * which is FEFO order, so page two continues where page one stopped even if a
 * batch was created in between.
 */
export function encodeBatchCursor(row: { expiryDate: string; id: string }): string {
  return Buffer.from(`${row.expiryDate}|${row.id}`, 'utf8').toString('base64url')
}

export function decodeBatchCursor(raw: string): { expiryDate: string; id: string } {
  const [expiryDate, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|')
  return { expiryDate: expiryDate ?? '', id: id ?? '' }
}

export async function list(bandExpression: string, filters: ListFilters): Promise<BatchRow[]> {
  const params: unknown[] = []
  const where: string[] = []

  if (filters.warehouseId !== undefined) {
    params.push(filters.warehouseId)
    where.push(`b.warehouse_id = $${params.length}`)
  }
  if (filters.itemId !== undefined) {
    params.push(filters.itemId)
    where.push(`b.item_id = $${params.length}`)
  }
  if (filters.hasStock === true) {
    where.push('COALESCE(bal.qty_on_hand, 0) > 0')
  }
  if (filters.expiryBefore !== undefined) {
    params.push(filters.expiryBefore)
    where.push(`b.expiry_date < $${params.length}::date`)
  }
  if (filters.cursor !== undefined && filters.cursor !== null) {
    const cursor = decodeBatchCursor(filters.cursor)
    params.push(cursor.expiryDate, cursor.id)
    where.push(`(b.expiry_date, b.id) > ($${params.length - 1}::date, $${params.length}::uuid)`)
  }

  params.push(filters.limit)

  const rows = await query<BatchRow>(
    `${BATCH_SELECT(bandExpression)}
     ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY b.expiry_date ASC, b.id ASC
     LIMIT $${params.length}`,
    params,
  )

  return filters.band === undefined ? rows : rows.filter((row) => row.band === filters.band)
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
