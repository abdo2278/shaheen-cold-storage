/**
 * SQL for chambers (plan section 7.8).
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type WarehouseRow = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  supervisorUserId: string | null
  supervisorName: string | null
  openingInventoryDate: string | null
  isActive: boolean
  sortOrder: number
}

const WAREHOUSE_SELECT = `
  SELECT w.id,
         w.code,
         w.name_ar AS "nameAr",
         w.name_en AS "nameEn",
         w.supervisor_user_id AS "supervisorUserId",
         s.full_name AS "supervisorName",
         w.opening_inventory_date::text AS "openingInventoryDate",
         w.is_active AS "isActive",
         w.sort_order AS "sortOrder"
    FROM warehouses w
    LEFT JOIN users s ON s.id = w.supervisor_user_id
`

/**
 * @param scopeWarehouseIds when set, only these chambers are returned. That is
 *        how a storekeeper's list is narrowed to their own chambers (plan
 *        section 6.3), applied in SQL rather than by hiding a screen.
 */
export async function list(input: {
  active?: boolean
  scopeWarehouseIds?: string[]
}): Promise<WarehouseRow[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.active !== undefined) {
    params.push(input.active)
    conditions.push(`w.is_active = $${params.length}`)
  }

  if (input.scopeWarehouseIds !== undefined) {
    params.push(input.scopeWarehouseIds)
    conditions.push(`w.id = ANY($${params.length}::uuid[])`)
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  return query<WarehouseRow>(
    `${WAREHOUSE_SELECT} ${where} ORDER BY w.sort_order ASC, w.code ASC`,
    params,
  )
}

export async function findById(id: string): Promise<WarehouseRow | undefined> {
  return queryOne<WarehouseRow>(`${WAREHOUSE_SELECT} WHERE w.id = $1`, [id])
}

export async function findIdByCode(code: string): Promise<string | null> {
  const row = await queryOne<{ id: string }>('SELECT id FROM warehouses WHERE code = $1', [code])
  return row?.id ?? null
}

export async function insert(
  tx: Tx,
  input: {
    code: string
    nameAr: string
    nameEn: string | null
    supervisorUserId: string | null
    sortOrder: number
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO warehouses (code, name_ar, name_en, supervisor_user_id, sort_order)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [input.code, input.nameAr, input.nameEn, input.supervisorUserId, input.sortOrder],
  )
  return result.rows[0]!
}

export async function update(
  tx: Tx,
  id: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    supervisorUserId?: string | null
    isActive?: boolean
    sortOrder?: number
  },
): Promise<void> {
  const sets: string[] = []
  const params: unknown[] = [id]

  if (patch.nameAr !== undefined) {
    params.push(patch.nameAr)
    sets.push(`name_ar = $${params.length}`)
  }
  if (patch.nameEn !== undefined) {
    params.push(patch.nameEn)
    sets.push(`name_en = $${params.length}`)
  }
  if (patch.supervisorUserId !== undefined) {
    params.push(patch.supervisorUserId)
    sets.push(`supervisor_user_id = $${params.length}`)
  }
  if (patch.isActive !== undefined) {
    params.push(patch.isActive)
    sets.push(`is_active = $${params.length}`)
  }
  if (patch.sortOrder !== undefined) {
    params.push(patch.sortOrder)
    sets.push(`sort_order = $${params.length}`)
  }

  if (sets.length === 0) return

  await tx.query(`UPDATE warehouses SET ${sets.join(', ')} WHERE id = $1`, params)
}

/** A supervisor must be an existing, active user. */
export async function findActiveUser(userId: string): Promise<{ id: string; fullName: string } | undefined> {
  return queryOne<{ id: string; fullName: string }>(
    'SELECT id, full_name AS "fullName" FROM users WHERE id = $1 AND is_active',
    [userId],
  )
}

export type ChamberItemRow = {
  itemId: string
  itemCode: string
  itemNameAr: string
  cartons: string
  batches: number
  nearestExpiry: string | null
  bands: Record<string, string>
}

/**
 * What one chamber holds right now, one row per item.
 *
 * The screen that shows this starts from the chamber, so a chamber with nothing
 * in it answers with an empty list rather than disappearing: the chamber itself
 * is the row the caller already has. An item keeps its row at zero once its
 * stock here has gone, because "this item was held here and is finished" is
 * what the chamber is asked about; an item that never had a batch here is not
 * listed at all, and a switched-off item drops out.
 */
export async function contents(warehouseId: string, bandExpression: string): Promise<ChamberItemRow[]> {
  return query<ChamberItemRow>(
    `WITH line AS (
       SELECT i.id,
              i.code,
              i.name_ar,
              ${bandExpression} AS band,
              COALESCE(bal.qty_on_hand, 0) AS qty,
              b.expiry_date
         FROM batches b
         JOIN items i ON i.id = b.item_id
         LEFT JOIN batch_balances bal ON bal.batch_id = b.id
        WHERE b.warehouse_id = $1
          AND i.is_active
     ), per_item AS (
       SELECT id,
              code,
              name_ar,
              SUM(qty)::numeric(14,3)::text AS cartons,
              COUNT(*)::int AS batches,
              MIN(expiry_date)::text AS "nearestExpiry"
         FROM line
        GROUP BY id, code, name_ar
     ), per_band AS (
       SELECT id, band, SUM(qty)::numeric(14,3)::text AS qty
         FROM line
        GROUP BY id, band
     )
     SELECT p.id AS "itemId",
            p.code AS "itemCode",
            p.name_ar AS "itemNameAr",
            p.cartons,
            p.batches,
            p."nearestExpiry",
            COALESCE(
              (SELECT jsonb_object_agg(b.band, b.qty) FROM per_band b WHERE b.id = p.id),
              '{}'::jsonb
            ) AS bands
       FROM per_item p
      ORDER BY p.name_ar ASC, p.code ASC`,
    [warehouseId],
  )
}

export type ChamberMovementRow = {
  id: string
  movementNo: string | null
  movementDate: string
  type: string
  qty: string
  qtyDelta: string
  itemCode: string
  itemNameAr: string
  storekeeperName: string | null
  permitNo: string | null
  permitYear: number | null
}

/** The last movements that touched this chamber, newest first. */
export async function movements(warehouseId: string, limit: number): Promise<ChamberMovementRow[]> {
  return query<ChamberMovementRow>(
    `SELECT m.id,
            m.movement_no AS "movementNo",
            m.movement_date::text AS "movementDate",
            m.type::text AS type,
            m.qty::text AS qty,
            m.qty_delta::text AS "qtyDelta",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            u.full_name AS "storekeeperName",
            p.permit_no AS "permitNo",
            p.permit_year AS "permitYear"
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN items i ON i.id = b.item_id
       LEFT JOIN users u ON u.id = m.storekeeper_user_id
       LEFT JOIN permits p ON p.id = m.permit_id
      WHERE b.warehouse_id = $1
      ORDER BY m.movement_date DESC, m.received_at DESC
      LIMIT $2`,
    [warehouseId, limit],
  )
}

export type ChamberTotalsRow = {
  warehouseId: string
  cartons: string
  items: number
  batches: number
  bands: Record<string, string>
}

/**
 * Cartons, item count and batch count per chamber, in one pass.
 *
 * Left-joined from warehouses on purpose: a chamber with nothing in it must come
 * back as zeros rather than as a missing row, because the list on the screen is
 * the list of chambers, not the list of chambers that happen to hold stock.
 *
 * A chamber whose balance is below zero is part of that total, not left out of
 * it: a line larger than the chamber held posts and leaves it short, and the
 * chamber list is where the shortage has to be visible.
 */
export async function totalsByChamber(bandExpression: string): Promise<ChamberTotalsRow[]> {
  return query<ChamberTotalsRow>(
    `WITH line AS (
       SELECT b.warehouse_id,
              ${bandExpression} AS band,
              bal.qty_on_hand AS qty,
              b.item_id
         FROM batches b
         JOIN batch_balances bal ON bal.batch_id = b.id
        WHERE COALESCE(bal.qty_on_hand, 0) <> 0
     ), per_chamber AS (
       SELECT w.id AS "warehouseId",
              COALESCE(SUM(l.qty), 0)::numeric(14,3)::text AS cartons,
              COUNT(DISTINCT l.item_id)::int AS items,
              COUNT(l.item_id)::int AS batches
         FROM warehouses w
         LEFT JOIN line l ON l.warehouse_id = w.id
        GROUP BY w.id
     ), per_band AS (
       SELECT warehouse_id, band, SUM(qty)::numeric(14,3)::text AS qty
         FROM line
        GROUP BY warehouse_id, band
     )
     SELECT p."warehouseId",
            p.cartons,
            p.items,
            p.batches,
            COALESCE(
              (SELECT jsonb_object_agg(b.band, b.qty) FROM per_band b WHERE b.warehouse_id = p."warehouseId"),
              '{}'::jsonb
            ) AS bands
       FROM per_chamber p`,
    [],
  )
}
