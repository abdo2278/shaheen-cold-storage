/**
 * The bell: what came in while nobody was looking.
 */
import { MOCKS_ENABLED, authHeaders, call, isMock } from './core'

/**
 * The bell (plan section 8).
 *
 * Nothing is stored about a notification except a dismissal: the server derives
 * every one of them from the ledger when this is called, so the bell cannot
 * disagree with the data it is about.
 */
export type NotificationSource =
  | 'negative_balance'
  | 'at_or_below_minimum'
  | 'zero_in_chamber'
  | 'expiring'
  | 'expiring_summary'
  | 'expired'
  | 'permit_pending'
  | 'permit_rejected'
  | 'account_locked'
  | 'import_rejected'
  | 'reconciliation_difference'
  | 'opening_missing'

export interface NotificationView {
  key: string
  source: NotificationSource
  severity: 'critical' | 'warning' | 'info'
  warehouseId: string
  warehouseNameAr: string
  itemId: string
  itemNameAr: string
  qty: number | null
  minQty: number | null
  expiryDate: string | null
  daysRemaining: number | null
  /** The permit sources carry the number a person recognises, and its state. */
  permitNo: string | null
  waitingDays: number | null
  lineCount: number | null
  decidedAt: string | null
  reason: string | null
  /** The account source carries who, until when, and after how many failures. */
  username: string | null
  lockedUntil: string | null
  attempts?: number | null
  /** The import sources carry the run they are about. */
  runId?: string | null
  fileName?: string | null
  rejectedRows?: number | null
  reconcileFailed?: number | null
  /** A chamber holding stock with no opening count. */
  batches?: number | null
  /** The month-ahead summary: how many cartons are inside the window. */
  cartons?: number | null
  withinDays?: number | null
  /** Where the notice belongs: the server decides, the shell follows. */
  href?: string
}

const MOCK_NOTIFICATIONS: NotificationView[] = [
  {
    key: 'negative_balance:mock-1',
    source: 'negative_balance',
    severity: 'critical',
    warehouseId: 'w1',
    warehouseNameAr: '1',
    itemId: 'i1',
    itemNameAr: 'دجاج مجمد',
    qty: -3,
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
  },
  {
    key: 'at_or_below_minimum:w1:i2',
    source: 'at_or_below_minimum',
    severity: 'warning',
    warehouseId: 'w1',
    warehouseNameAr: '1',
    itemId: 'i2',
    itemNameAr: 'لحم بقري',
    qty: 4,
    minQty: 10,
    expiryDate: null,
    daysRemaining: null,
    permitNo: null,
    waitingDays: null,
    lineCount: null,
    decidedAt: null,
    reason: null,
    username: null,
    lockedUntil: null,
  },
  {
    key: 'expiring:mock-3',
    source: 'expiring',
    severity: 'warning',
    warehouseId: 'w2',
    warehouseNameAr: '3',
    itemId: 'i3',
    itemNameAr: 'سمك فيليه',
    qty: 40,
    minQty: null,
    expiryDate: '2026-12-19',
    daysRemaining: 10,
    permitNo: null,
    waitingDays: null,
    lineCount: null,
    decidedAt: null,
    reason: null,
    username: null,
    lockedUntil: null,
  },
  {
    key: 'permit_pending:mock-p1', source: 'permit_pending', severity: 'warning',
    warehouseId: '', warehouseNameAr: '', itemId: '', itemNameAr: '', qty: null, minQty: null, expiryDate: null, daysRemaining: null,
    permitNo: '1042', waitingDays: 3, lineCount: 4, decidedAt: null, reason: null, username: null, lockedUntil: null,
  },
  {
    key: 'permit_rejected:mock-p2', source: 'permit_rejected', severity: 'warning',
    warehouseId: '', warehouseNameAr: '', itemId: '', itemNameAr: '', qty: null, minQty: null, expiryDate: null, daysRemaining: null,
    permitNo: '1038', waitingDays: null, lineCount: 2, decidedAt: '2026-12-08T09:00:00Z', reason: 'الكمية أكبر من المتاح', username: null, lockedUntil: null,
  },
  {
    key: 'account_locked:mock-u1', source: 'account_locked', severity: 'critical',
    warehouseId: '', warehouseNameAr: '', itemId: '', itemNameAr: '', qty: null, minQty: null, expiryDate: null, daysRemaining: null,
    permitNo: null, waitingDays: null, lineCount: null, decidedAt: null, reason: null, username: 'store_demo', lockedUntil: '2026-12-09T10:30:00Z',
  }
]

export async function fetchNotifications(): Promise<{ count: number; items: NotificationView[] }> {
  if (MOCKS_ENABLED && isMock()) return { count: MOCK_NOTIFICATIONS.length, items: MOCK_NOTIFICATIONS }
  return call('/notifications')
}

export async function dismissNotification(key: string): Promise<void> {
  if (MOCKS_ENABLED && isMock()) return
  await call('/notifications/dismiss', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ key }),
  })
  }
