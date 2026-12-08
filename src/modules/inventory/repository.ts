/**
 * SQL for the inventory reads (plan section 7.10).
 *
 * None of these queries lock anything. They are the screens the admin and the
 * storekeeper look at while other people are moving stock, so they read the
 * statement's own snapshot and never block a dispatch.
 */
import { query } from '../../db/pool.js'
import type { ExpiryBand } from '../../lib/expiry.js'

export type FefoRow = {
  id: string
  warehouseId: string
  itemId: string
  itemCode: string
  productionDate: string
  expiryDate: string
  qtyOnHand: number
  band: ExpiryBand
  suggestedQty: number
}

/**
 * FEFO: first expired, first out. Expiry date first, then production date as
 * the tie-break, because two batches can share an expiry date.
 */
export async function fefo(
  bandExpression: string,
  input: { warehouseId: string; itemId: string; qty: number },
): Promise<FefoRow[]> {
  const rows = await query<Omit<FefoRow, 'suggestedQty'>>(
    `SELECT b.id,
            b.warehouse_id AS "warehouseId",
            b.item_id AS "itemId",
            i.code AS "itemCode",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            COALESCE(bal.qty_on_hand, 0) AS "qtyOnHand",
            ${bandExpression} AS "band"
       FROM batches b
       JOIN items i ON i.id = b.item_id
       LEFT JOIN batch_balances bal ON bal.batch_id = b.id
      WHERE b.warehouse_id = $1
        AND b.item_id = $2
        AND COALESCE(bal.qty_on_hand, 0) > 0
      ORDER BY b.expiry_date ASC, b.production_date ASC, b.id ASC`,
    [input.warehouseId, input.itemId],
  )

  let remaining = input.qty
  return rows.map((row) => {
    const suggestedQty = Math.max(0, Math.min(row.qtyOnHand, remaining))
    remaining -= suggestedQty
    return { ...row, suggestedQty }
  })
}

export type SummaryRow = {
  warehouseId: string
  warehouseCode: string
  itemId: string
  itemCode: string
  band: ExpiryBand
  cartons: number
  batches: number
}

export async function summary(
  bandExpression: string,
  input: { warehouseId?: string },
): Promise<SummaryRow[]> {
  const params: unknown[] = []
  const where: string[] = ['COALESCE(bal.qty_on_hand, 0) > 0']

  if (input.warehouseId !== undefined) {
    params.push(input.warehouseId)
    where.push(`b.warehouse_id = $${params.length}`)
  }

  return query<SummaryRow>(
    `SELECT w.id AS "warehouseId",
            w.code AS "warehouseCode",
            i.id AS "itemId",
            i.code AS "itemCode",
            ${bandExpression} AS "band",
            SUM(bal.qty_on_hand)::int AS "cartons",
            COUNT(*)::int AS "batches"
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       JOIN batch_balances bal ON bal.batch_id = b.id
      WHERE ${where.join(' AND ')}
      GROUP BY w.id, w.code, i.id, i.code, ${bandExpression}
      ORDER BY w.code ASC, i.code ASC, "band" ASC`,
    params,
  )
}

export type SnapshotRow = {
  id: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qtyOnHand: number
  band: ExpiryBand
}

/** The offline cache the phone downloads for one chamber (plan section 7.10). */
export async function snapshot(bandExpression: string, warehouseId: string): Promise<SnapshotRow[]> {
  return query<SnapshotRow>(
    `SELECT b.id,
            b.item_id AS "itemId",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            COALESCE(bal.qty_on_hand, 0) AS "qtyOnHand",
            ${bandExpression} AS "band"
       FROM batches b
       JOIN items i ON i.id = b.item_id
       LEFT JOIN batch_balances bal ON bal.batch_id = b.id
      WHERE b.warehouse_id = $1
        AND COALESCE(bal.qty_on_hand, 0) > 0
      ORDER BY i.code ASC, b.expiry_date ASC, b.id ASC`,
    [warehouseId],
  )
}
