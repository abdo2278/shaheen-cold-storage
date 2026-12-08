/**
 * SQL for settings (plan section 7.21).
 */
import type { Tx } from '../../db/pool.js'
import { query } from '../../db/pool.js'
import type { SettingValue } from '../../lib/settings-catalogue.js'

export type SettingRow = {
  key: string
  value: SettingValue
  updatedBy: string | null
  updatedByName: string | null
  updatedAt: Date
}

export async function listAll(): Promise<SettingRow[]> {
  return query<SettingRow>(
    `SELECT s.key,
            s.value_json AS value,
            s.updated_by AS "updatedBy",
            u.full_name AS "updatedByName",
            s.updated_at AS "updatedAt"
       FROM settings s
       LEFT JOIN users u ON u.id = s.updated_by
      ORDER BY s.key ASC`,
  )
}

export async function findByKey(key: string): Promise<SettingRow | undefined> {
  const rows = await query<SettingRow>(
    `SELECT s.key,
            s.value_json AS value,
            s.updated_by AS "updatedBy",
            u.full_name AS "updatedByName",
            s.updated_at AS "updatedAt"
       FROM settings s
       LEFT JOIN users u ON u.id = s.updated_by
      WHERE s.key = $1`,
    [key],
  )
  return rows[0]
}

export async function upsert(
  tx: Tx,
  key: string,
  value: SettingValue,
  updatedBy: string,
): Promise<void> {
  await tx.query(
    `INSERT INTO settings (key, value_json, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3, now())
     ON CONFLICT (key) DO UPDATE
        SET value_json = EXCLUDED.value_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()`,
    [key, JSON.stringify(value), updatedBy],
  )
}
