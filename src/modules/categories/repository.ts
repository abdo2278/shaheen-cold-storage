/**
 * SQL for categories (plan section 7.6). Small on purpose: there are about ten.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type CategoryRow = {
  id: string
  nameAr: string
  nameEn: string | null
  sortOrder: number
  itemCount: number
}

const CATEGORY_SELECT = `
  SELECT c.id,
         c.name_ar AS "nameAr",
         c.name_en AS "nameEn",
         c.sort_order AS "sortOrder",
         (SELECT count(*)::int FROM items i WHERE i.category_id = c.id) AS "itemCount"
    FROM categories c
`

export async function list(): Promise<CategoryRow[]> {
  return query<CategoryRow>(`${CATEGORY_SELECT} ORDER BY c.sort_order ASC, c.name_ar ASC`)
}

export async function findById(id: string): Promise<CategoryRow | undefined> {
  return queryOne<CategoryRow>(`${CATEGORY_SELECT} WHERE c.id = $1`, [id])
}

export async function insert(
  tx: Tx,
  input: { nameAr: string; nameEn: string | null; sortOrder: number },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO categories (name_ar, name_en, sort_order)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [input.nameAr, input.nameEn, input.sortOrder],
  )
  return result.rows[0]!
}

export async function update(
  tx: Tx,
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; sortOrder?: number },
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
  if (patch.sortOrder !== undefined) {
    params.push(patch.sortOrder)
    sets.push(`sort_order = $${params.length}`)
  }

  if (sets.length === 0) return

  await tx.query(`UPDATE categories SET ${sets.join(', ')} WHERE id = $1`, params)
}
