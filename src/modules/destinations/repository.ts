/**
 * SQL for destinations (plan section 7.6).
 *
 * The table has been there since 020_master_data.sql; what was missing was a way
 * to read and curate it. The list is short (a few customers), so it is returned
 * whole, the same way categories are.
 */
import type { Tx } from '../../db/pool.js'
import { query, queryOne } from '../../db/pool.js'

export type DestinationRow = {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
  /**
   * How many movements already name this destination. The admin reads it as
   * "is anything pointing here", which is the reason a destination is retired
   * with is_active rather than deleted.
   */
  movementCount: number
}

const DESTINATION_SELECT = `
  SELECT d.id,
         d.name_ar AS "nameAr",
         d.name_en AS "nameEn",
         d.is_active AS "isActive",
         (SELECT count(*)::int FROM movements m WHERE m.destination_id = d.id) AS "movementCount"
    FROM destinations d
`

export async function list(input: { active?: boolean }): Promise<DestinationRow[]> {
  const params: unknown[] = []
  const where: string[] = []

  if (input.active !== undefined) {
    params.push(input.active)
    where.push(`d.is_active = $${params.length}`)
  }

  return query<DestinationRow>(
    `${DESTINATION_SELECT}
     ${where.length === 0 ? '' : `WHERE ${where.join(' AND ')}`}
     ORDER BY d.name_ar ASC`,
    params,
  )
}

export async function findById(id: string): Promise<DestinationRow | undefined> {
  return queryOne<DestinationRow>(`${DESTINATION_SELECT} WHERE d.id = $1`, [id])
}

/**
 * The id of a destination already carrying this name, if any.
 *
 * Compared on the trimmed, lowercased name so "عميل أ" and " عميل أ " are the
 * same destination. This is a check, not a unique index: the import created
 * destinations out of whatever the old workbook wrote in that column, and a
 * constraint added over that data would refuse to apply on the owner's database.
 * A new duplicate is refused here; the ones the import already made stay, and
 * the admin sees them side by side in the list and retires the ones he does not
 * use.
 */
export async function findByName(nameAr: string, excludeId?: string): Promise<{ id: string } | undefined> {
  return queryOne<{ id: string }>(
    `SELECT id
       FROM destinations
      WHERE lower(btrim(name_ar)) = lower(btrim($1))
        AND ($2::uuid IS NULL OR id <> $2::uuid)
      LIMIT 1`,
    [nameAr, excludeId ?? null],
  )
}

export async function insert(
  tx: Tx,
  input: { nameAr: string; nameEn: string | null },
): Promise<{ id: string }> {
  const result = await tx.query<{ id: string }>(
    `INSERT INTO destinations (name_ar, name_en)
     VALUES ($1, $2)
     RETURNING id`,
    [input.nameAr, input.nameEn],
  )
  return result.rows[0]!
}

export async function update(
  tx: Tx,
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; isActive?: boolean },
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
  if (patch.isActive !== undefined) {
    params.push(patch.isActive)
    sets.push(`is_active = $${params.length}`)
  }

  if (sets.length === 0) return

  await tx.query(`UPDATE destinations SET ${sets.join(', ')} WHERE id = $1`, params)
}
