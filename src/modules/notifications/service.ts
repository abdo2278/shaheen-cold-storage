/**
 * The bell (plan section 8): what needs a person's attention, derived on read.
 *
 * The decision the owner approved: nothing is stored about a notification except
 * a dismissal. Every source is a query over data that already exists, so a
 * notification appears when the condition becomes true and disappears when it is
 * fixed, with no worker, no queue and no chance of the bell disagreeing with the
 * ledger.
 *
 * A storekeeper sees their own chambers only, and only the sources that concern
 * their work. An admin sees everything. A viewer sees the stock sources, because
 * a viewer's job is to look.
 */
import type { AuthContext } from '../../types/fastify.js'
import { loadThresholds } from '../../lib/expiry.js'
import * as repo from './repository.js'

export type NotificationSource =
  | 'negative_balance'
  | 'at_or_below_minimum'
  | 'zero_in_chamber'
  | 'expiring'
  | 'permit_pending'
  | 'permit_rejected'
  | 'account_locked'
  | 'import_rejected'
  | 'reconciliation_difference'
  | 'opening_missing'

export type NotificationSeverity = 'critical' | 'warning' | 'info'

export type NotificationItem = {
  /** Stable across reads, so a dismissal sticks to the thing, not to a position. */
  key: string
  source: NotificationSource
  severity: NotificationSeverity
  warehouseId: string
  warehouseNameAr: string
  itemId: string
  itemNameAr: string
  qty: number | null
  minQty: number | null
  expiryDate: string | null
  daysRemaining: number | null
  /** Set for the permit sources: the number a person recognises the permit by. */
  permitNo: string | null
  /** Set for a permit that has been waiting. */
  waitingDays: number | null
  lineCount: number | null
  /** Set for a rejected permit: the decision date and the reason given. */
  decidedAt: string | null
  reason: string | null
  /** Set for a locked account. */
  username: string | null
  lockedUntil: string | null
  /** Set for an import source: the run the notice is about. */
  runId?: string | null
  fileName?: string | null
  rejectedRows?: number | null
  reconcileFailed?: number | null
  /** Set for a chamber with stock and no opening count. */
  batches?: number | null
  /** Where tapping the notice goes: the screen the thing is on, and the row. */
  href: string
}

const SEVERITY_ORDER: Record<NotificationSeverity, number> = { critical: 0, warning: 1, info: 2 }

/**
 * The order the sources are grouped in: what can hurt the stock first, then the
 * queue, then the paperwork.
 */
const SOURCE_ORDER: Record<NotificationSource, number> = {
  negative_balance: 0,
  reconciliation_difference: 1,
  at_or_below_minimum: 2,
  zero_in_chamber: 3,
  expiring: 4,
  opening_missing: 5,
  permit_pending: 6,
  permit_rejected: 7,
  import_rejected: 8,
  account_locked: 9,
}

/**
 * Where a notice sends the person who taps it: the screen the thing is on, with
 * the row it is about, so a tap lands on the record and not on a list to search.
 */
function hrefOf(item: Omit<NotificationItem, 'href'>): string {
  const id = item.key.slice(item.key.indexOf(':') + 1)
  switch (item.source) {
    case 'negative_balance':
    case 'expiring':
      return `/?tab=batches&batch=${encodeURIComponent(id)}`
    case 'at_or_below_minimum':
    case 'zero_in_chamber':
      return `/?tab=items&item=${encodeURIComponent(item.itemId)}`
    case 'permit_pending':
    case 'permit_rejected':
      return `/?tab=permits&permit=${encodeURIComponent(id)}`
    case 'account_locked':
      return '/?tab=users'
    case 'import_rejected':
    case 'reconciliation_difference':
      return `/?tab=import&run=${encodeURIComponent(item.runId ?? id)}`
    case 'opening_missing':
      return `/?tab=import&chamber=${encodeURIComponent(item.warehouseId)}`
  }
}

/** A storekeeper is narrowed to their chambers; everyone else sees the shop. */
function scopeOf(auth: AuthContext): string[] | null {
  return auth.role === 'storekeeper' ? auth.warehouseIds : null
}

function daysUntil(date: string): number {
  const oneDay = 86_400_000
  const today = new Date()
  const midnight = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((Date.parse(`${date}T00:00:00Z`) - midnight) / oneDay)
}

export async function list(auth: AuthContext): Promise<{ count: number; items: NotificationItem[] }> {
  const scope = scopeOf(auth)
  // The same thresholds the expiry report uses, so the bell and the report never
  // disagree about what "close to expiry" means.
  const redDays = (await loadThresholds()).red
  const [negative, belowMinimum, zero, expiring, dismissed] = await Promise.all([
    repo.negativeBalances(scope),
    repo.atOrBelowMinimum(scope),
    repo.zeroInChamber(scope),
    repo.expiring(scope, redDays),
    repo.dismissedKeys(auth.userId),
  ])

  const items: Array<Omit<NotificationItem, 'href'>> = [
    ...negative.map((row) => ({
      key: `negative_balance:${row.batch_id}`,
      source: 'negative_balance' as const,
      severity: 'critical' as const,
      warehouseId: row.warehouse_id,
      warehouseNameAr: row.warehouse_name_ar,
      itemId: row.item_id,
      itemNameAr: row.item_name_ar,
      qty: row.qty,
      minQty: null,
      expiryDate: null,
      daysRemaining: null,
      permitNo: null,
      waitingDays: null,
      lineCount: null,
      decidedAt: null,
      reason: null,
      username: null,
      lockedUntil: null,
    })),
    ...belowMinimum.map((row) => ({
      key: `at_or_below_minimum:${row.warehouse_id}:${row.item_id}`,
      source: 'at_or_below_minimum' as const,
      severity: 'warning' as const,
      warehouseId: row.warehouse_id,
      warehouseNameAr: row.warehouse_name_ar,
      itemId: row.item_id,
      itemNameAr: row.item_name_ar,
      qty: row.qty,
      minQty: row.min_qty,
      expiryDate: null,
      daysRemaining: null,
      permitNo: null,
      waitingDays: null,
      lineCount: null,
      decidedAt: null,
      reason: null,
      username: null,
      lockedUntil: null,
    })),
    ...zero.map((row) => ({
      key: `zero_in_chamber:${row.warehouse_id}:${row.item_id}`,
      source: 'zero_in_chamber' as const,
      severity: 'warning' as const,
      warehouseId: row.warehouse_id,
      warehouseNameAr: row.warehouse_name_ar,
      itemId: row.item_id,
      itemNameAr: row.item_name_ar,
      qty: 0,
      minQty: row.min_qty,
      expiryDate: null,
      daysRemaining: null,
      permitNo: null,
      waitingDays: null,
      lineCount: null,
      decidedAt: null,
      reason: null,
      username: null,
      lockedUntil: null,
    })),
    ...expiring.map((row) => ({
      key: `expiring:${row.batch_id}`,
      source: 'expiring' as const,
      severity: 'warning' as const,
      warehouseId: row.warehouse_id,
      warehouseNameAr: row.warehouse_name_ar,
      itemId: row.item_id,
      itemNameAr: row.item_name_ar,
      qty: row.qty,
      minQty: null,
      expiryDate: row.expiry_date,
      daysRemaining: daysUntil(row.expiry_date),
      permitNo: null,
      waitingDays: null,
      lineCount: null,
      decidedAt: null,
      reason: null,
      username: null,
      lockedUntil: null,
    })),
  ]

  // Permits waiting for a decision are the approver's queue, and a locked account
  // is an account fact: both are the admin's, never the shop floor's.
  if (auth.role === 'admin') {
    const waiting = await repo.permitsWaiting(scope, 1)
    const locked = await repo.lockedAccounts()
    items.push(
      ...waiting.map((row) => ({
        key: `permit_pending:${row.permit_id}`,
        source: 'permit_pending' as const,
        severity: 'warning' as const,
        warehouseId: row.warehouse_id,
        warehouseNameAr: row.warehouse_name_ar,
        itemId: '',
        itemNameAr: '',
        qty: null,
        minQty: null,
        expiryDate: null,
        daysRemaining: null,
        permitNo: row.permit_no,
        waitingDays: row.waiting_days,
        lineCount: row.line_count,
        decidedAt: null,
        reason: null,
        username: null,
        lockedUntil: null,
      })),
      ...locked.map((row) => ({
        key: `account_locked:${row.user_id}`,
        source: 'account_locked' as const,
        severity: 'critical' as const,
        warehouseId: '',
        warehouseNameAr: '',
        itemId: '',
        itemNameAr: '',
        qty: null,
        minQty: null,
        expiryDate: null,
        daysRemaining: null,
        permitNo: null,
        waitingDays: null,
        lineCount: null,
        decidedAt: null,
        reason: null,
        username: row.username,
        lockedUntil: row.locked_until,
      })),
    )
  }

  // A rejection belongs to the storekeeper who raised the permit, and to nobody
  // else: it is the answer to something they sent.
  if (auth.role === 'storekeeper' || auth.role === 'admin') {
    const rejected = await repo.rejectedPermitsFor(auth.userId)
    items.push(
      ...rejected.map((row) => ({
        key: `permit_rejected:${row.permit_id}`,
        source: 'permit_rejected' as const,
        severity: 'warning' as const,
        warehouseId: row.warehouse_id,
        warehouseNameAr: row.warehouse_name_ar,
        itemId: '',
        itemNameAr: '',
        qty: null,
        minQty: null,
        expiryDate: null,
        daysRemaining: null,
        permitNo: row.permit_no,
        waitingDays: null,
        lineCount: null,
        decidedAt: row.decided_at,
        reason: row.reason,
        username: null,
        lockedUntil: null,
      })),
    )
  }

  // The import's own work: a run that came back with refused rows, a run whose
  // reconciliation did not pass, and a chamber holding stock with no opening
  // count. All three are the admin's, like the rest of the import.
  if (auth.role === 'admin') {
    const [runs, missing] = await Promise.all([
      repo.importRunsWithProblems(),
      repo.chambersWithoutOpeningCount(scope),
    ])
    const blank = {
      warehouseId: '',
      warehouseNameAr: '',
      itemId: '',
      itemNameAr: '',
      qty: null,
      minQty: null,
      expiryDate: null,
      daysRemaining: null,
      permitNo: null,
      waitingDays: null,
      lineCount: null,
      decidedAt: null,
      reason: null,
      username: null,
      lockedUntil: null,
    }
    items.push(
      ...runs
        .filter((row) => row.rejected_rows > 0)
        .map((row) => ({
          ...blank,
          key: `import_rejected:${row.run_id}`,
          source: 'import_rejected' as const,
          severity: 'warning' as const,
          runId: row.run_id,
          fileName: row.file_name,
          rejectedRows: row.rejected_rows,
        })),
      ...runs
        .filter((row) => row.reconcile_failed > 0)
        .map((row) => ({
          ...blank,
          key: `reconciliation_difference:${row.run_id}`,
          source: 'reconciliation_difference' as const,
          severity: 'critical' as const,
          runId: row.run_id,
          fileName: row.file_name,
          reconcileFailed: row.reconcile_failed,
        })),
      ...missing.map((row) => ({
        ...blank,
        key: `opening_missing:${row.warehouse_id}`,
        source: 'opening_missing' as const,
        severity: 'info' as const,
        warehouseId: row.warehouse_id,
        warehouseNameAr: row.warehouse_name_ar,
        batches: row.batches,
      })),
    )
  }

  const kept = items.filter((item) => !dismissed.has(item.key))
  const withLinks: NotificationItem[] = kept.map((item) => ({ ...item, href: hrefOf(item) }))
  withLinks.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] ||
      (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0) ||
      a.itemNameAr.localeCompare(b.itemNameAr, 'ar'),
  )

  return { count: withLinks.length, items: withLinks }
}

export async function dismiss(auth: AuthContext, key: string): Promise<void> {
  await repo.dismiss(auth.userId, key)
}
