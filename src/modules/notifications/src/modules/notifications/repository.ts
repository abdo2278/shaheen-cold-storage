/**
 * The queries behind the bell (plan section 8, notifications).
 *
 * Each function answers one source and returns the rows that make a notification
 * worth showing. Nothing is stored: the bell is read from the ledger, the batches
 * and the permits every time it is asked for, so it cannot drift from the data.
 *
 * A storekeeper is narrowed to their own chambers by passing their warehouse ids;
 * `null` means no narrowing, which is what an admin and a viewer get.
 */
import { query } from '../../db/pool.js'

/** Builds "AND <column> = ANY($n::uuid[])" and keeps the parameter list in step. */
function scope(column: string, warehouseIds: string[] | null, params: unknown[]): string {
  if (warehouseIds === null) return ''
  params.push(warehouseIds)
  return ` AND ${column} = ANY($${params.length}::uuid[])`
}

export type StockAlertRow = {
  warehouse_id: string
  warehouse_name_ar: string
  item_id: string
  item_name_ar: string
  min_qty: number | null
  qty: number
}

export type NegativeRow = {
  batch_id: string
  warehouse_id: string
  warehouse_name_ar: string
  item_id: string
  item_name_ar: string
  qty: number
}

const STOCK_SELECT = `
  SELECT b.warehouse_id, w.name_ar AS warehouse_name_ar, i.id AS item_id, i.name_ar AS item_name_ar,
         i.min_qty, sum(bb.qty_on_hand)::int AS qty
    FROM batch_balances bb
    JOIN batches b ON b.id = bb.batch_id
    JOIN items i ON i.id = b.item_id
    JOIN warehouses w ON w.id = b.warehouse_id
   WHERE b.item_id IS NOT NULL`

/** Stock below zero: a dispatch larger than the chamber held was recorded, as the owner asked. */
export async function negativeBalances(warehouseIds: string[] | null): Promise<NegativeRow[]> {
  const params: unknown[] = []
  return query<NegativeRow>(
    `SELECT b.id AS batch_id, b.warehouse_id, w.name_ar AS warehouse_name_ar,
            i.id AS item_id, i.name_ar AS item_name_ar, bb.qty_on_hand::int AS qty
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
       JOIN items i ON i.id = b.item_id
       JOIN warehouses w ON w.id = b.warehouse_id
      WHERE bb.qty_on_hand < 0${scope('b.warehouse_id', warehouseIds, params)}
      ORDER BY bb.qty_on_hand ASC
      LIMIT 50`,
    params,
  )
}

/** Stock at or below the item's minimum, but not at zero: zero is its own notice. */
export async function atOrBelowMinimum(warehouseIds: string[] | null): Promise<StockAlertRow[]> {
  const params: unknown[] = []
  return query<StockAlertRow>(
    `${STOCK_SELECT}${scope('b.warehouse_id', warehouseIds, params)}
      GROUP BY b.warehouse_id, w.name_ar, i.id, i.name_ar, i.min_qty
     HAVING i.min_qty IS NOT NULL AND sum(bb.qty_on_hand) > 0 AND sum(bb.qty_on_hand) <= i.min_qty
      ORDER BY sum(bb.qty_on_hand) ASC
      LIMIT 50`,
    params,
  )
}

/** An item the chamber has had and now holds none of. */
export async function zeroInChamber(warehouseIds: string[] | null): Promise<StockAlertRow[]> {
  const params: unknown[] = []
  return query<StockAlertRow>(
    `${STOCK_SELECT}${scope('b.warehouse_id', warehouseIds, params)}
      GROUP BY b.warehouse_id, w.name_ar, i.id, i.name_ar, i.min_qty
     HAVING sum(bb.qty_on_hand) = 0
      ORDER BY i.name_ar
      LIMIT 50`,
    params,
  )
}

export type ExpiringRow = {
  batch_id: string
  warehouse_id: string
  warehouse_name_ar: string
  item_id: string
  item_name_ar: string
  expiry_date: string
  qty: number
}

/** Stock that is still on hand and inside the red band of the expiry thresholds. */
export async function expiring(warehouseIds: string[] | null, withinDays: number): Promise<ExpiringRow[]> {
  const params: unknown[] = [withinDays]
  return query<ExpiringRow>(
    `SELECT b.id AS batch_id, b.warehouse_id, w.name_ar AS warehouse_name_ar,
            i.id AS item_id, i.name_ar AS item_name_ar,
            to_char(b.expiry_date, 'YYYY-MM-DD') AS expiry_date,
            sum(bb.qty_on_hand)::int AS qty
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
       JOIN items i ON i.id = b.item_id
       JOIN warehouses w ON w.id = b.warehouse_id
      WHERE bb.qty_on_hand > 0
        AND b.expiry_date <= CURRENT_DATE + $1::int${scope('b.warehouse_id', warehouseIds, params)}
      GROUP BY b.id, b.warehouse_id, w.name_ar, i.id, i.name_ar, b.expiry_date
      ORDER BY b.expiry_date ASC
      LIMIT 50`,
    params,
  )
}

/** The keys this user has already dismissed. */
export async function dismissedKeys(userId: string): Promise<Set<string>> {
  const rows = await query<{ notification_key: string }>(
    'SELECT notification_key FROM notification_dismissals WHERE user_id = $1',
    [userId],
  )
  return new Set(rows.map((row) => row.notification_key))
}

export async function dismiss(userId: string, key: string): Promise<void> {
  await query(
    `INSERT INTO notification_dismissals (user_id, notification_key) VALUES ($1, $2)
     ON CONFLICT (user_id, notification_key) DO NOTHING`,
    [userId, key],
  )
}
