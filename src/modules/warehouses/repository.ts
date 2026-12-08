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
