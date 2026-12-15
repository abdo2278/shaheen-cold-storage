/**
 * Expiry bands (plan section 7.10: "bands come from settings, not hard-coded").
 *
 * One function decides the band, and the SQL in the inventory queries uses the
 * same rule through bandSql() below, so a screen and a report can never disagree
 * about what "red" means.
 *
 * Days remaining counts the expiry date itself as day 0. A batch that expired
 * yesterday is 'expired', a batch that expires today is 'red'.
 */
import { query } from '../db/pool.js'
import { CAIRO_TODAY_SQL, todayInCairo } from './dates.js'

export type ExpiryBand = 'expired' | 'red' | 'orange' | 'yellow' | 'ok'

export type ExpiryThresholds = {
  /** Upper bound of the red band, in days before expiry. */
  red: number
  orange: number
  yellow: number
}

/** Plan appendix A, table 102: 30 / 60 / 90 until an admin changes them. */
export const DEFAULT_THRESHOLDS: ExpiryThresholds = { red: 30, orange: 60, yellow: 90 }

export function daysUntil(expiryDate: string, asOf: string = today()): number {
  const day = 24 * 60 * 60 * 1000
  return Math.round((Date.parse(`${expiryDate}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / day)
}

export function today(): string {
  return todayInCairo()
}

export function bandFor(daysRemaining: number, thresholds: ExpiryThresholds): ExpiryBand {
  if (daysRemaining < 0) return 'expired'
  if (daysRemaining <= thresholds.red) return 'red'
  if (daysRemaining <= thresholds.orange) return 'orange'
  if (daysRemaining <= thresholds.yellow) return 'yellow'
  return 'ok'
}

/**
 * The same rule as SQL, for the queries that filter or group by band.
 *
 * The three numbers are interpolated, not passed as parameters, because they
 * appear in a CASE that several queries share and a parameter list that shifts
 * is how a query silently reads the wrong value. That is only safe because they
 * are checked to be whole numbers first; anything else throws here instead of
 * reaching the database.
 */
export function bandSql(expiryColumn: string, thresholds: ExpiryThresholds): string {
  for (const value of [thresholds.red, thresholds.orange, thresholds.yellow]) {
    if (!Number.isInteger(value) || value < 0 || value > 3650) {
      throw new Error(`expiry threshold is not a whole number of days: ${value}`)
    }
  }

  const today = CAIRO_TODAY_SQL
  return `CASE
            WHEN ${expiryColumn} < ${today} THEN 'expired'
            WHEN (${expiryColumn} - ${today}) <= ${thresholds.red} THEN 'red'
            WHEN (${expiryColumn} - ${today}) <= ${thresholds.orange} THEN 'orange'
            WHEN (${expiryColumn} - ${today}) <= ${thresholds.yellow} THEN 'yellow'
            ELSE 'ok'
          END`
}

/** Reads the three thresholds from settings, falling back to the defaults. */
export async function loadThresholds(): Promise<ExpiryThresholds> {
  const rows = await query<{ key: string; value: number | string }>(
    `SELECT key, value_json AS "value"
       FROM settings
      WHERE key IN ('expiry.thresholds.red', 'expiry.thresholds.orange', 'expiry.thresholds.yellow')`,
  )

  const byKey = new Map(rows.map((row) => [row.key, Number(row.value)]))
  return {
    red: byKey.get('expiry.thresholds.red') ?? DEFAULT_THRESHOLDS.red,
    orange: byKey.get('expiry.thresholds.orange') ?? DEFAULT_THRESHOLDS.orange,
    yellow: byKey.get('expiry.thresholds.yellow') ?? DEFAULT_THRESHOLDS.yellow,
  }
}
