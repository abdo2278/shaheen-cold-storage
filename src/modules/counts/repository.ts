/**
 * SQL for الجرد الفعلي (the physical count).
 *
 * Every read joins the chamber, the item and the batch, because the screen shows
 * a code, a name and an expiry date, never a uuid. Quantities are cast to
 * float8: numeric arrives as a string in node-postgres, and a difference that is
 * a string compares and renders wrongly.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type CountHeader = {
  id: string
  warehouseId: string
  warehouseCode: string
  warehouseNameAr: string
  status: 'draft' | 'closed'
  note: string | null
  openedBy: string
  openedAt: string
  closedBy: string | null
  closedAt: string | null
  closedNote: string | null
}

export type CountLine = {
  batchId: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  bookQty: number
  /** The book right now. Different from bookQty means the chamber moved. */
  bookQtyNow: number
  countedQty: number | null
  countedAt: string | null
  movementId: string | null
  stale: boolean
}

const HEADER = `
  SELECT c.id,
         c.warehouse_id AS "warehouseId",
         w.code AS "warehouseCode",
         w.name_ar AS "warehouseNameAr",
         c.status,
         c.note,
         u.username AS "openedBy",
         c.opened_at AS "openedAt",
         cu.username AS "closedBy",
         c.closed_at AS "closedAt",
         c.closed_note AS "closedNote"
    FROM stock_counts c
    JOIN warehouses w ON w.id = c.warehouse_id
    JOIN users u ON u.id = c.opened_by
    LEFT JOIN users cu ON cu.id = c.closed_by`

export async function openDraft(
  tx: Tx,
  input: { warehouseId: string; note: string | null; userId: string },
): Promise<string> {
  const created = await tx.query<{ id: string }>(
    `INSERT INTO stock_counts (warehouse_id, note, opened_by) VALUES ($1, $2, $3) RETURNING id`,
    [input.warehouseId, input.note, input.userId],
  )
  const id = created.rows[0]!.id
  await fillLines(tx, id)
  return id
}

/**
 * Copies the book onto the lines. Batches with no balance row are skipped: a
 * batch that never moved has nothing to count, and a zero line would only add
 * noise to the screen.
 */
export async function fillLines(tx: Tx, countId: string): Promise<number> {
  const result = await tx.query(
    `INSERT INTO stock_count_lines (count_id, batch_id, book_qty)
     SELECT $1, b.id, bb.qty_on_hand
       FROM stock_counts c
       JOIN batches b ON b.warehouse_id = c.warehouse_id
       JOIN batch_balances bb ON bb.batch_id = b.id
      WHERE c.id = $1
     ON CONFLICT (count_id, batch_id) DO NOTHING`,
    [countId],
  )
  return result.rowCount ?? 0
}

/** Re-reads the book for every line that has no count yet, and for all of them on refresh. */
export async function refreshBook(tx: Tx, countId: string): Promise<void> {
  await tx.query(
    `UPDATE stock_count_lines l
        SET book_qty = bb.qty_on_hand
       FROM batch_balances bb
      WHERE bb.batch_id = l.batch_id AND l.count_id = $1`,
    [countId],
  )
}

export async function lockCount(tx: Tx, countId: string): Promise<CountHeader | undefined> {
  const locked = await tx.query<{ id: string }>(
    'SELECT id FROM stock_counts WHERE id = $1 FOR UPDATE',
    [countId],
  )
  if (locked.rowCount === 0) return undefined
  return findHeader(tx, countId)
}

export async function findHeader(client: Tx | undefined, countId: string): Promise<CountHeader | undefined> {
  const sql = `${HEADER} WHERE c.id = $1`
  return client === undefined ? queryOne<CountHeader>(sql, [countId]) : client.query<CountHeader>(sql, [countId]).then((r) => r.rows[0])
}

/**
 * What a blank count sheet needs: the lines a count would hold right now, in the
 * order the count screen shows them, and nothing else.
 *
 * No quantity is selected on purpose. The sheet the counter carries is blind: a
 * book number on the paper invites copying it, and a number that reaches the
 * browser can be read from the page even if it is hidden on the paper.
 */
/** The chamber a sheet is printed for: its code and Arabic name. */
export async function findChamber(
  id: string,
): Promise<{ id: string; code: string; nameAr: string } | undefined> {
  const rows = await query<{ id: string; code: string; nameAr: string }>(
    `SELECT id, code, name_ar AS "nameAr" FROM warehouses WHERE id = $1::uuid`,
    [id],
  )
  return rows[0]
}

export type SheetLine = {
  batchId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
}

export async function sheetLines(
  warehouseId: string,
  warehouseIds: string[] | undefined,
): Promise<SheetLine[]> {
  const params: unknown[] = [warehouseId]
  const narrowed =
    warehouseIds === undefined
      ? ''
      : `AND b.warehouse_id = ANY($${params.push(warehouseIds)}::uuid[])`
  return await query<SheetLine>(
    `SELECT b.id AS "batchId",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate"
       FROM batches b
       JOIN items i ON i.id = b.item_id
       JOIN batch_balances bb ON bb.batch_id = b.id
      WHERE b.warehouse_id = $1::uuid ${narrowed}
      ORDER BY i.name_ar, b.expiry_date`,
    params,
  )
}

export async function linesOf(client: Tx | undefined, countId: string): Promise<CountLine[]> {
  const sql = `
    SELECT l.batch_id AS "batchId",
           b.item_id AS "itemId",
           i.code AS "itemCode",
           i.name_ar AS "itemNameAr",
           b.production_date::text AS "productionDate",
           b.expiry_date::text AS "expiryDate",
           l.book_qty::float8 AS "bookQty",
           COALESCE(bb.qty_on_hand, 0)::float8 AS "bookQtyNow",
           l.counted_qty::float8 AS "countedQty",
           l.counted_at AS "countedAt",
           l.movement_id AS "movementId",
           (COALESCE(bb.qty_on_hand, 0) <> l.book_qty) AS stale
      FROM stock_count_lines l
      JOIN batches b ON b.id = l.batch_id
      JOIN items i ON i.id = b.item_id
      LEFT JOIN batch_balances bb ON bb.batch_id = l.batch_id
     WHERE l.count_id = $1
     ORDER BY i.name_ar, b.expiry_date`
  const rows =
    client === undefined
      ? await query<CountLine>(sql, [countId])
      : (await client.query<CountLine>(sql, [countId])).rows
  return rows
}

export async function setCounted(
  tx: Tx,
  countId: string,
  batchId: string,
  countedQty: number | null,
): Promise<number> {
  const result = await tx.query(
    `UPDATE stock_count_lines
        SET counted_qty = $3, counted_at = CASE WHEN $3::numeric IS NULL THEN NULL ELSE now() END
      WHERE count_id = $1 AND batch_id = $2`,
    [countId, batchId, countedQty],
  )
  return result.rowCount ?? 0
}

export async function markSettled(tx: Tx, countId: string, batchId: string, movementId: string): Promise<void> {
  await tx.query('UPDATE stock_count_lines SET movement_id = $3 WHERE count_id = $1 AND batch_id = $2', [
    countId,
    batchId,
    movementId,
  ])
}

export async function close(
  tx: Tx,
  countId: string,
  userId: string,
  note: string | null,
): Promise<void> {
  await tx.query(
    `UPDATE stock_counts
        SET status = 'closed', closed_by = $2, closed_at = now(), closed_note = COALESCE($3, closed_note)
      WHERE id = $1`,
    [countId, userId, note],
  )
}

export async function removeDraft(tx: Tx, countId: string): Promise<void> {
  await tx.query('DELETE FROM stock_counts WHERE id = $1', [countId])
}

export type CountListRow = CountHeader & { lines: number; counted: number; differences: number }

export async function list(filters: {
  status?: 'draft' | 'closed'
  scopeWarehouseIds?: string[]
  limit: number
  offset: number
}): Promise<{
  rows: CountListRow[]
  total: number
}> {
  const where: string[] = []
  const params: unknown[] = []
  if (filters.status !== undefined) {
    params.push(filters.status)
    where.push(`c.status = $${params.length}`)
  }
  if (filters.scopeWarehouseIds !== undefined) {
    params.push(filters.scopeWarehouseIds)
    where.push(`c.warehouse_id = ANY($${params.length}::uuid[])`)
  }
  const clause = where.length === 0 ? '' : `WHERE ${where.join(' AND ')}`

  const total = await queryOne<{ total: number }>(
    `SELECT count(*)::int AS total FROM stock_counts c ${clause}`,
    params,
  )

  const rows = await query<CountListRow>(
    `SELECT c.id,
            c.warehouse_id AS "warehouseId",
            w.code AS "warehouseCode",
            w.name_ar AS "warehouseNameAr",
            c.status,
            c.note,
            u.username AS "openedBy",
            c.opened_at AS "openedAt",
            cu.username AS "closedBy",
            c.closed_at AS "closedAt",
            c.closed_note AS "closedNote",
            (SELECT count(*)::int FROM stock_count_lines l WHERE l.count_id = c.id) AS lines,
            (SELECT count(*)::int FROM stock_count_lines l
              WHERE l.count_id = c.id AND l.counted_qty IS NOT NULL) AS counted,
            (SELECT count(*)::int FROM stock_count_lines l
              WHERE l.count_id = c.id AND l.counted_qty IS NOT NULL AND l.counted_qty <> l.book_qty) AS differences
       FROM stock_counts c
       JOIN warehouses w ON w.id = c.warehouse_id
       JOIN users u ON u.id = c.opened_by
       LEFT JOIN users cu ON cu.id = c.closed_by
       ${clause}
      ORDER BY c.opened_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filters.limit, filters.offset],
  )

  return { rows, total: total?.total ?? 0 }
}
