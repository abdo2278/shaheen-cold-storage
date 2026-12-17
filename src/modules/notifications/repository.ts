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
import { CAIRO_TODAY_SQL } from '../../lib/dates.js'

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

/** How many days ahead the bell warns about expiry (its own setting). */
export async function notifyDays(): Promise<number> {
  const rows = await query<{ value: number | string }>(
    `SELECT value_json AS "value" FROM settings WHERE key = 'expiry.notifyDays'`,
  )
  const value = Number(rows[0]?.value)
  return Number.isFinite(value) && value > 0 ? value : 30
}

/**
 * Stock still on hand that expires within the warning window, today or later.
 *
 * The lower bound is the point: a batch that expired last week is not "close to
 * expiring", it has expired, and it is a different notice with a different word
 * (owner's rule: منتهي, never قريب الانتهاء). Without the bound both states came
 * through this one query under one label.
 */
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
        AND b.expiry_date >= ${CAIRO_TODAY_SQL}
        AND b.expiry_date <= ${CAIRO_TODAY_SQL} + $1::int${scope('b.warehouse_id', warehouseIds, params)}
      GROUP BY b.id, b.warehouse_id, w.name_ar, i.id, i.name_ar, b.expiry_date
      ORDER BY b.expiry_date ASC
      LIMIT 50`,
    params,
  )
}

/** Stock still on hand whose expiry date has already passed. */
export async function expired(warehouseIds: string[] | null): Promise<ExpiringRow[]> {
  const params: unknown[] = []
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
        AND b.expiry_date < ${CAIRO_TODAY_SQL}${scope('b.warehouse_id', warehouseIds, params)}
      GROUP BY b.id, b.warehouse_id, w.name_ar, i.id, i.name_ar, b.expiry_date
      ORDER BY b.expiry_date ASC
      LIMIT 50`,
    params,
  )
}

/**
 * The month ahead in one line: how many batches, how many cartons, in how many
 * chambers. The per-batch list is capped at 50, so without this the bell would
 * quietly drop the rest of a chamber that is all close to expiry.
 */
export async function expiringSummary(
  warehouseIds: string[] | null,
  withinDays: number,
): Promise<{ batches: number; cartons: number }> {
  const params: unknown[] = [withinDays]
  const rows = await query<{ batches: number; cartons: number }>(
    `SELECT count(*)::int AS batches,
            coalesce(sum(bb.qty_on_hand), 0)::int AS cartons
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
      WHERE bb.qty_on_hand > 0
        AND b.expiry_date >= ${CAIRO_TODAY_SQL}
        AND b.expiry_date <= ${CAIRO_TODAY_SQL} + $1::int${scope('b.warehouse_id', warehouseIds, params)}`,
    params,
  )
  return rows[0] ?? { batches: 0, cartons: 0 }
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

export type PendingPermitRow = {
  permit_id: string
  permit_no: string
  warehouse_id: string
  warehouse_name_ar: string
  waiting_days: number
  line_count: number
}

/**
 * Permits that have been waiting for a decision for more than a day. The permit
 * is the unit a person recognises, so the notice names the number and counts its
 * lines rather than listing them.
 */
export async function permitsWaiting(warehouseIds: string[] | null, days: number): Promise<PendingPermitRow[]> {
  const params: unknown[] = [days]
  return query<PendingPermitRow>(
    `SELECT p.id AS permit_id, p.permit_no, p.warehouse_id, w.name_ar AS warehouse_name_ar,
            floor(extract(epoch FROM (now() - p.created_at)) / 86400)::int AS waiting_days,
            (SELECT count(*)::int FROM permit_lines pl WHERE pl.permit_id = p.id) AS line_count
       FROM permits p
       JOIN warehouses w ON w.id = p.warehouse_id
      WHERE p.status = 'pending'
        AND p.created_at <= now() - ($1::int * interval '1 day')${scope('p.warehouse_id', warehouseIds, params)}
      ORDER BY p.created_at ASC
      LIMIT 50`,
    params,
  )
}

export type RejectedPermitRow = {
  permit_id: string
  permit_no: string
  warehouse_id: string
  warehouse_name_ar: string
  decided_at: string
  reason: string | null
}

/** A rejection is the storekeeper's own business: it goes to whoever raised it. */
export async function rejectedPermitsFor(userId: string): Promise<RejectedPermitRow[]> {
  return query<RejectedPermitRow>(
    `SELECT p.id AS permit_id, p.permit_no, p.warehouse_id, w.name_ar AS warehouse_name_ar,
            to_char(p.decided_at, 'YYYY-MM-DD') AS decided_at, p.decision_reason AS reason
       FROM permits p
       JOIN warehouses w ON w.id = p.warehouse_id
      WHERE p.status = 'rejected'
        AND p.storekeeper_user_id = $1
        AND p.decided_at IS NOT NULL
        AND p.decided_at > now() - interval '30 days'
      ORDER BY p.decided_at DESC
      LIMIT 50`,
    [userId],
  )
}

export type LockedAccountRow = {
  user_id: string
  username: string
  locked_until: string
  /** The count is the why: five failures in the window is what locked it. */
  failed_attempts: number
}

/** Accounts still inside their lockout. Admin only: it is an account fact, not stock. */
export async function lockedAccounts(): Promise<LockedAccountRow[]> {
  return query<LockedAccountRow>(
    `SELECT id AS user_id, username, to_char(locked_until, 'YYYY-MM-DD HH24:MI') AS locked_until,
            failed_attempts
       FROM users
      WHERE locked_until IS NOT NULL AND locked_until > now()
      ORDER BY locked_until DESC
      LIMIT 50`,
  )
}

export type ImportProblemRow = {
  run_id: string
  file_name: string
  status: string
  created_at: string
  rejected_rows: number
  reconcile_failed: number
}

/**
 * Import runs that came back with something to look at: rows the cleaner refused,
 * or a reconciliation check that did not pass.
 *
 * A run that was undone is history and says nothing about the shop now, so it is
 * left out. The counts live in the run's own summary and reconciliation jsonb, so
 * the bell reads them where the import screen reads them and the two cannot
 * disagree.
 */
export async function importRunsWithProblems(): Promise<ImportProblemRow[]> {
  const rejected = `(COALESCE((r.summary->'counts'->>'rejectedBatches')::int, 0)
                   + COALESCE((r.summary->'counts'->>'rejectedMovements')::int, 0))`
  return query<ImportProblemRow>(
    `SELECT r.id AS run_id,
            r.file_name,
            r.status,
            r.created_at::text AS created_at,
            ${rejected} AS rejected_rows,
            COALESCE((r.reconciliation->>'failed')::int, 0) AS reconcile_failed
       FROM import_runs r
      WHERE r.status IN ('preview', 'committed', 'failed')
        AND (${rejected} > 0 OR COALESCE((r.reconciliation->>'failed')::int, 0) > 0)
      ORDER BY r.created_at DESC
      LIMIT 20`,
  )
}

export type OpeningMissingRow = { warehouse_id: string; warehouse_name_ar: string; batches: number }

/**
 * A chamber that holds stock and has no opening count at all: its first cartons
 * have no counted origin, which is the gap the opening count exists to close.
 *
 * A chamber whose opening count was posted is not a notification, whatever its
 * stock does afterwards.
 */
export async function chambersWithoutOpeningCount(
  warehouseIds: string[] | null,
): Promise<OpeningMissingRow[]> {
  const params: unknown[] = []
  return query<OpeningMissingRow>(
    `SELECT w.id AS warehouse_id, w.name_ar AS warehouse_name_ar, count(DISTINCT b.id)::int AS batches
       FROM warehouses w
       JOIN batches b ON b.warehouse_id = w.id
       JOIN batch_balances bb ON bb.batch_id = b.id AND bb.qty_on_hand <> 0
      WHERE NOT EXISTS (SELECT 1 FROM opening_counts oc WHERE oc.warehouse_id = w.id)${scope('w.id', warehouseIds, params)}
      GROUP BY w.id, w.name_ar
      ORDER BY w.name_ar`,
    params,
  )
}
