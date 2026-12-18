/**
 * Stock counts: the list, one count, and the sheet a storekeeper counts
 * against.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

export interface CountHeader {
  id: string
  warehouseId: string
  warehouseCode: string
  warehouseNameAr: string
  status: 'draft' | 'closed'
  note: string | null
  openedBy: string
  openedAt: string
  closedBy: string | null
  closedAt: string | null
  closedNote: string | null
}

export interface CountLine {
  batchId: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  bookQty: number
  bookQtyNow: number
  countedQty: number | null
  countedAt: string | null
  movementId: string | null
  stale: boolean
}

export interface CountListRow extends CountHeader {
  lines: number
  counted: number
  differences: number
}

export type CountDetail = { count: CountHeader; lines: CountLine[] }

export const fetchCounts = (page: number, status?: 'draft' | 'closed') =>
  MOCKS_ENABLED && isMock()
    ? // One open draft, so the count sheet behind the register can be opened and
      // looked at without a database: the screen whose numbers a storekeeper
      // types is the one a screenshot has to be able to reach.
      Promise.resolve({
        data: [
          {
            ...MOCK_COUNT,
            lines: MOCK_COUNT_LINES.length,
            counted: MOCK_COUNT_LINES.filter((line) => line.countedQty !== null).length,
            differences: MOCK_COUNT_LINES.filter(
              (line) => line.countedQty !== null && line.countedQty !== line.bookQty,
            ).length,
          },
        ] as CountListRow[],
        page: { page: 1, limit: 30, total: 1, hasMore: false },
      })
    : call<{ data: CountListRow[]; page: { page: number; limit: number; total: number; hasMore: boolean } }>(
        `/counts?page=${page}${status === undefined ? '' : `&status=${status}`}`,
      )

export const fetchCount = (id: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ count: MOCK_COUNT, lines: MOCK_COUNT_LINES })
    : call<CountDetail>(`/counts/${id}`)

/**
 * The blank count sheet for one chamber: the lines a count opened now would
 * hold, in the same order, and no quantities at all.
 *
 * The paper the counter carries is blind. Leaving the book numbers out of this
 * answer, not only off the paper, means they cannot be read from the page.
 */
export interface CountSheetLine {
  batchId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
}

export interface CountSheet {
  warehouse: { id: string; code: string; nameAr: string }
  lines: CountSheetLine[]
}

export const fetchCountSheet = (warehouseId: string) =>
  call<CountSheet>(`/counts/sheet?warehouseId=${encodeURIComponent(warehouseId)}`)

export const openStockCount = (warehouseId: string, note?: string) =>
  call<CountDetail>('/counts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(note === undefined || note.trim() === '' ? { warehouseId } : { warehouseId, note }),
  })

export const setCountLine = (id: string, batchId: string, countedQty: number | null) =>
  call<CountDetail>(`/counts/${id}/lines/${batchId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ countedQty }),
  })

export const refreshCount = (id: string) =>
  call<CountDetail & { added: number }>(`/counts/${id}/refresh`, { method: 'POST' })

export const closeStockCount = (id: string, note?: string) =>
  call<CountDetail & { settled: number }>(`/counts/${id}/close`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(note === undefined || note.trim() === '' ? {} : { note }),
  })

export const cancelStockCount = (id: string) => call<void>(`/counts/${id}`, { method: 'DELETE' })

/** Only the mock mode uses these: a screenshot of the screen needs no server. */
const MOCK_COUNT: CountHeader = {
  id: 'mock-count',
  warehouseId: 'mock-warehouse',
  warehouseCode: 'CH-1',
  warehouseNameAr: 'عنبر 1',
  status: 'draft',
  note: null,
  openedBy: 'admin',
  openedAt: new Date().toISOString(),
  closedBy: null,
  closedAt: null,
  closedNote: null,
}

const MOCK_COUNT_LINES: CountLine[] = [
  {
    batchId: 'mock-batch-1',
    itemId: 'mock-item-1',
    itemCode: 'CHK-01',
    itemNameAr: 'دجاج مجمد',
    productionDate: '2026-01-01',
    expiryDate: '2026-07-01',
    bookQty: 120,
    bookQtyNow: 120,
    countedQty: 117,
    countedAt: new Date().toISOString(),
    movementId: null,
    stale: false,
  },
]
