/**
 * SQL for items and their shelf-life versions (plan section 7.6 and 5.10).
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type ItemRow = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  unit: string
  isActive: boolean
  categoryId: string
  categoryNameAr: string
  shelfLifeMonths: number | null
  shelfLifeEffectiveFrom: string | null
  /** Cartons. Null means the bell does not watch this item. */
  minQty: number | null
}

/** Every carton of this item that sits in any chamber right now. */
export async function stockOnHand(itemId: string): Promise<string> {
  const row = await queryOne<{ qty: string }>(
    `SELECT COALESCE(SUM(bal.qty_on_hand), 0)::numeric(14,3)::text AS qty
       FROM batches b
       JOIN batch_balances bal ON bal.batch_id = b.id
      WHERE b.item_id = $1`,
    [itemId],
  )
  return row?.qty ?? '0'
}

export type ShelfLifeRow = {
  id: string
  months: number
  effectiveFrom: string
  reason: string
  createdBy: string
  createdByName: string
  createdAt: Date
}

const ITEM_SELECT = `
  SELECT i.id,
         i.code,
         i.name_ar AS "nameAr",
         i.name_en AS "nameEn",
         i.unit,
         i.is_active AS "isActive",
         i.min_qty AS "minQty",
         i.category_id AS "categoryId",
         c.name_ar AS "categoryNameAr",
         csl.months AS "shelfLifeMonths",
         csl.effective_from::text AS "shelfLifeEffectiveFrom"
    FROM items i
    JOIN categories c ON c.id = i.category_id
    LEFT JOIN item_shelf_life_current csl ON csl.item_id = i.id
`

const SORT_COLUMNS: Record<string, string> = {
  nameAr: 'i.name_ar',
  code: 'i.code',
}

export async function listItems(input: {
  search?: string
  categoryId?: string
  active?: boolean
  sort: string
  order: 'asc' | 'desc'
  limit: number
  cursor: { value: string | number | null; id: string } | null
  /** Rows to skip, when the screen asks by page instead of by cursor. */
  offset?: number
}): Promise<ItemRow[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    conditions.push(`(i.code ILIKE $${params.length} OR i.name_ar ILIKE $${params.length} OR i.name_en ILIKE $${params.length})`)
  }

  if (input.categoryId !== undefined) {
    params.push(input.categoryId)
    conditions.push(`i.category_id = $${params.length}`)
  }

  if (input.active !== undefined) {
    params.push(input.active)
    conditions.push(`i.is_active = $${params.length}`)
  }

  const sortColumn = SORT_COLUMNS[input.sort] ?? SORT_COLUMNS.nameAr!

  if (input.cursor !== null) {
    params.push(input.cursor.value, input.cursor.id)
    const comparison = input.order === 'asc' ? '>' : '<'
    conditions.push(
      `(${sortColumn}, i.id) ${comparison} ($${params.length - 1}::text, $${params.length}::uuid)`,
    )
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const direction = input.order === 'asc' ? 'ASC' : 'DESC'

  const offset = input.offset ?? 0
  params.push(input.offset === undefined ? input.limit + 1 : input.limit, offset)

  return query<ItemRow>(
    `${ITEM_SELECT}
     ${where}
     ORDER BY ${sortColumn} ${direction}, i.id ${direction}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  )
}

/**
 * How many items the same filters match, for the page line on the screen.
 *
 * The cursor list could not answer this, and a screen that shows "صفحة 1 من 4"
 * has to know the 4. The filters are built the same way as in listItems, without
 * the cursor, so the count and the rows always describe the same set.
 */
export async function countItems(input: {
  search?: string
  categoryId?: string
  active?: boolean
}): Promise<number> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (input.search !== undefined) {
    params.push(`%${input.search}%`)
    conditions.push(
      `(i.code ILIKE $${params.length} OR i.name_ar ILIKE $${params.length} OR i.name_en ILIKE $${params.length})`,
    )
  }
  if (input.categoryId !== undefined) {
    params.push(input.categoryId)
    conditions.push(`i.category_id = $${params.length}`)
  }
  if (input.active !== undefined) {
    params.push(input.active)
    conditions.push(`i.is_active = $${params.length}`)
  }

  const rows = await query<{ total: number }>(
    `SELECT count(*)::int AS total FROM items i ${conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''}`,
    params,
  )
  return rows[0]?.total ?? 0
}

export async function findItemById(id: string): Promise<ItemRow | undefined> {
  return queryOne<ItemRow>(`${ITEM_SELECT} WHERE i.id = $1`, [id])
}

export async function findIdByCode(code: string): Promise<string | null> {
  const row = await queryOne<{ id: string }>('SELECT id FROM items WHERE code = $1', [code])
  return row?.id ?? null
}

export async function categoryExists(categoryId: string): Promise<boolean> {
  const row = await queryOne<{ id: string }>('SELECT id FROM categories WHERE id = $1', [categoryId])
  return row !== undefined
}

export async function insertItem(
  tx: Tx,
  input: {
    code: string
    nameAr: string
    nameEn: string | null
    categoryId: string
  },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO items (code, name_ar, name_en, category_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [input.code, input.nameAr, input.nameEn, input.categoryId],
  )
  return result.rows[0]!
}

export async function updateItem(
  tx: Tx,
  id: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    categoryId?: string
    isActive?: boolean
    minQty?: number | null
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
  if (patch.categoryId !== undefined) {
    params.push(patch.categoryId)
    sets.push(`category_id = $${params.length}`)
  }
  if (patch.isActive !== undefined) {
    params.push(patch.isActive)
    sets.push(`is_active = $${params.length}`)
  }
  if (patch.minQty !== undefined) {
    params.push(patch.minQty)
    sets.push(`min_qty = $${params.length}`)
  }

  if (sets.length === 0) return

  await tx.query(`UPDATE items SET ${sets.join(', ')} WHERE id = $1`, params)
}

export async function listShelfLife(itemId: string): Promise<ShelfLifeRow[]> {
  return query<ShelfLifeRow>(
    `SELECT s.id,
            s.months,
            s.effective_from::text AS "effectiveFrom",
            s.reason,
            s.created_by AS "createdBy",
            u.full_name AS "createdByName",
            s.created_at AS "createdAt"
       FROM item_shelf_life s
       JOIN users u ON u.id = s.created_by
      WHERE s.item_id = $1
      ORDER BY s.effective_from DESC`,
    [itemId],
  )
}

export async function insertShelfLife(
  tx: Tx,
  input: { itemId: string; months: number; effectiveFrom: string; reason: string; createdBy: string },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO item_shelf_life (item_id, months, effective_from, reason, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [input.itemId, input.months, input.effectiveFrom, input.reason, input.createdBy],
  )
  return result.rows[0]!
}

export async function shelfLifeVersionExists(itemId: string, effectiveFrom: string): Promise<boolean> {
  const row = await queryOne<{ id: string }>(
    'SELECT id FROM item_shelf_life WHERE item_id = $1 AND effective_from = $2',
    [itemId, effectiveFrom],
  )
  return row !== undefined
}
