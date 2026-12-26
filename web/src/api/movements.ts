/**
 * The ledger: its rows, its filters, and the four ways a row is posted.
 */
import { MOCK_BATCHES } from './batches'
import { MOCKS_ENABLED, call, isMock } from './core'

/**
 * الحركات اليدوية: the ledger, and the four entries an admin makes by hand.
 *
 * Every one of these posts one movement through the same server path the
 * workbook import uses, so the balance, the conflict check and the audit trail
 * are the ones already tested.
 */
export type MovementType = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'

export interface MovementRow {
  id: string
  batchId: string
  /** The item and chamber names come with the row, so no screen has to look them up. */
  itemId?: string
  itemCode?: string
  itemNameAr?: string
  warehouseId?: string
  warehouseCode?: string
  warehouseNameAr?: string
  productionDate?: string
  expiryDate?: string
  type: MovementType
  qty: number
  qtyDelta: number
  movementDate: string
  permitNo: string | null
  receiverName: string | null
  reason: string | null
  reversesMovementId: string | null
  /** The app itself, or the owner's workbook. */
  /** The movement_source enum: how the row reached the ledger. */
  source: 'app' | 'excel_import' | 'opening_count' | 'excel' | 'import' | 'count'
  storekeeperUsername: string
  receivedAt: string
}

export interface ItemOption {
  id: string
  code: string
  nameAr: string
  categoryNameAr: string
  /**
   * The item's shelf life in months, so a screen that is about to record a batch
   * can say what its expiry will be before it is written. Null when the register
   * holds no shelf life for the item, which the server refuses anyway.
   */
  shelfLifeMonths: number | null
}

const MOCK_MOVEMENTS: MovementRow[] = [
  {
    id: 'mv-5',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    type: 'adjustment',
    qty: 6,
    qtyDelta: 6,
    movementDate: '2026-12-08',
    permitNo: null,
    receiverName: null,
    reason: 'جرد زائد',
    reversesMovementId: null,
    source: 'app',
    storekeeperUsername: 'admin',
    receivedAt: '2026-12-08T08:10:00Z',
  },
  {
    id: 'mv-6',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    type: 'adjustment',
    qty: 4,
    qtyDelta: -4,
    movementDate: '2026-12-08',
    permitNo: null,
    receiverName: null,
    reason: 'جرد ناقص',
    reversesMovementId: null,
    source: 'app',
    storekeeperUsername: 'admin',
    receivedAt: '2026-12-08T08:05:00Z',
  },
  {
    id: 'mv-7',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    type: 'inflow',
    qty: 40,
    qtyDelta: 40,
    movementDate: '2026-12-08',
    permitNo: null,
    receiverName: null,
    reason: 'تسويه',
    reversesMovementId: null,
    source: 'excel_import',
    storekeeperUsername: 'admin',
    receivedAt: '2026-12-08T08:00:00Z',
  },
  {
    id: 'mv-1',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    type: 'outflow',
    qty: 30,
    qtyDelta: -30,
    movementDate: '2026-12-07',
    permitNo: '1043',
    receiverName: 'مستلم تجريبي',
    reason: null,
    reversesMovementId: null,
    storekeeperUsername: 'storekeeper',
    source: 'app',
    receivedAt: '2026-12-07T09:12:00Z',
  },
  {
    id: 'mv-2',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    type: 'inflow',
    qty: 120,
    qtyDelta: 120,
    movementDate: '2026-12-05',
    permitNo: null,
    receiverName: null,
    reason: null,
    reversesMovementId: null,
    storekeeperUsername: 'admin',
    source: 'app',
    receivedAt: '2026-12-05T08:02:00Z',
  },
  {
    id: 'mv-3',
    batchId: '9f1c1c7e-0000-4000-8000-000000000002',
    type: 'adjustment',
    qty: 0,
    qtyDelta: -4,
    movementDate: '2026-12-03',
    permitNo: null,
    receiverName: null,
    reason: 'كسر أثناء النقل',
    reversesMovementId: null,
    storekeeperUsername: 'admin',
    source: 'app',
    receivedAt: '2026-12-03T11:40:00Z',
  },
  {
    id: 'mv-4',
    batchId: '9f1c1c7e-0000-4000-8000-000000000002',
    type: 'return',
    qty: 6,
    qtyDelta: 6,
    movementDate: '2026-12-01',
    permitNo: null,
    receiverName: null,
    reason: 'مرتجع من العميل',
    reversesMovementId: null,
    storekeeperUsername: 'storekeeper',
    source: 'app',
    receivedAt: '2026-12-01T14:20:00Z',
  },
]

export const MOCK_ITEMS: ItemOption[] = [
  { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', categoryNameAr: 'دواجن', shelfLifeMonths: 12 },
  { id: 'it-2', code: 'BEEF-02', nameAr: 'لحم بقري', categoryNameAr: 'لحوم', shelfLifeMonths: 9 },
]

export type MovementFilters = {
  limit?: number
  itemId?: string
  /** The mock has no item ids on its batches, so it matches the name it shows. */
  itemName?: string
  expiryDate?: string
  /**
   * The type filter: any of `inflow`, `outflow`, `return`, `adjustmentIn`,
   * `adjustmentOut`, `reversal`, `opening`. Empty or missing means every type.
   */
  types?: string[]
  /** Which page of the list, counted from 1. The screen pages at 30. */
  page?: number
}

/** One page of the ledger, and how many rows the same filters match in all. */
export const fetchMovementPage = (
  filters: MovementFilters = {},
): Promise<{ rows: MovementRow[]; total: number }> => {
  const limit = filters.limit ?? 30
  if (MOCKS_ENABLED && isMock()) {
    return fetchMovements({ ...filters, limit, page: filters.page }).then((rows) => ({
      rows,
      total: rows.length,
    }))
  }
  const params = new URLSearchParams({ limit: String(limit), page: String(filters.page ?? 1) })
  if (filters.itemId !== undefined) params.set('itemId', filters.itemId)
  if (filters.expiryDate !== undefined) params.set('expiryDate', filters.expiryDate)
  if (filters.types !== undefined && filters.types.length > 0) params.set('types', filters.types.join(','))
  return call<{ data: MovementRow[]; page?: { total?: number } }>(`/movements?${params.toString()}`).then((body) => ({
    rows: body.data,
    total: body.page?.total ?? body.data.length,
  }))
}

export const fetchMovements = (filters: number | MovementFilters = 50) => {
  const asked: MovementFilters = typeof filters === 'number' ? { limit: filters } : filters
  const limit = asked.limit ?? 50
  if (MOCKS_ENABLED && isMock()) {
    const types = asked.types ?? []
    const matchesType = (row: MovementRow): boolean =>
      types.length === 0 ||
      types.some((token) => {
        if (token === 'opening') return row.source === 'opening_count'
        if (token === 'inflow') return row.type === 'inflow' && row.source !== 'opening_count'
        if (token === 'adjustmentIn') return row.type === 'adjustment' && Number(row.qtyDelta) > 0
        if (token === 'adjustmentOut') return row.type === 'adjustment' && Number(row.qtyDelta) < 0
        return row.type === token
      })
    const rows = MOCK_MOVEMENTS.filter((row) => {
      const batch = MOCK_BATCHES.find((candidate) => candidate.batchId === row.batchId)
      if (asked.itemName !== undefined && batch?.itemName !== asked.itemName) return false
      if (asked.expiryDate !== undefined && batch?.expiryDate !== asked.expiryDate) return false
      if (!matchesType(row)) return false
      return true
    })
    return Promise.resolve(rows.slice(0, limit))
  }
  const params = new URLSearchParams({ limit: String(limit) })
  if (asked.itemId !== undefined) params.set('itemId', asked.itemId)
  if (asked.expiryDate !== undefined) params.set('expiryDate', asked.expiryDate)
  if (asked.types !== undefined && asked.types.length > 0) params.set('types', asked.types.join(','))
  return call<{ data: MovementRow[] }>(`/movements?${params.toString()}`).then((body) => body.data)
}

export const postReturn = (body: { batchId: string; qty: number; movementDate: string; note?: string }) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>('/movements/return', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const postAdjustment = (body: { batchId: string; qtyDelta: number; reason: string; movementDate: string }) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>('/movements/adjustment', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const reverseMovement = (id: string, reason: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>(`/movements/${id}/reverse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason }),
      })

export const postOpeningInventory = (body: {
  warehouseId: string
  countDate: string
  countedBy: string
  note?: string
  lines: Array<{ itemId: string; productionDate: string; countedCartons: number }>
}) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>('/opening-inventory', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
