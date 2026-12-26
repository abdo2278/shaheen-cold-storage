/**
 * One day of dispatch, and one item's own movements.
 */
import { MOCKS_ENABLED, call, isMock } from './core'
import { fetchItemSweep } from './items'
import { MOCK_ITEMS } from './movements'

export type DispatchDailyRow = {
  itemCode: string
  itemNameAr: string
  productionDate: string
  inflow: string
  outflow: string
  returned: string
  total: string
}

export type DispatchDailyReport = {
  date: string
  rows: DispatchDailyRow[]
  totals: { inflow: string; outflow: string; returned: string; total: string }
}

/**
 * The mock's one story for December. Every panel reads these movements, so the
 * daily sheet, a range and an item's ledger cannot disagree about a date.
 * 07-12 has nothing on it, which is the day a range has to leave out.
 */
type MockMovement = {
  date: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  type: 'inflow' | 'outflow' | 'return'
  qty: number
  permitNo: string | null
}

const MOCK_DECEMBER_MOVEMENTS: MockMovement[] = [
  { date: '2026-12-06', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', type: 'inflow', qty: 240, permitNo: null },
  { date: '2026-12-06', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', productionDate: '2026-10-20', type: 'outflow', qty: 12, permitNo: '1043' },
  { date: '2026-12-06', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', productionDate: '2026-10-20', type: 'return', qty: 4, permitNo: '1043' },
  { date: '2026-12-08', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', type: 'outflow', qty: 30, permitNo: '1044' },
  { date: '2026-12-08', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', productionDate: '2026-10-20', type: 'inflow', qty: 20, permitNo: null },
]

/** One day of the mock's movements, grouped the way the real sheet groups them. */
function mockSheet(date: string): DispatchDailyReport {
  const rows = new Map<string, DispatchDailyRow>()
  for (const movement of MOCK_DECEMBER_MOVEMENTS) {
    if (movement.date !== date) continue
    const key = `${movement.itemCode}|${movement.productionDate}`
    const row = rows.get(key) ?? {
      itemCode: movement.itemCode,
      itemNameAr: movement.itemNameAr,
      productionDate: movement.productionDate,
      inflow: '0.000',
      outflow: '0.000',
      returned: '0.000',
      total: '0.000',
    }
    const add = (field: 'inflow' | 'outflow' | 'returned') =>
      (Number(row[field]) + movement.qty).toFixed(3)
    if (movement.type === 'inflow') row.inflow = add('inflow')
    if (movement.type === 'outflow') row.outflow = add('outflow')
    if (movement.type === 'return') row.returned = add('returned')
    row.total = (Number(row.inflow) + Number(row.outflow) + Number(row.returned)).toFixed(3)
    rows.set(key, row)
  }
  const list = [...rows.values()].sort((a, b) => a.productionDate.localeCompare(b.productionDate))
  const sum = (pick: (row: DispatchDailyRow) => string) =>
    list.reduce((running, row) => running + Number(pick(row)), 0).toFixed(3)
  return {
    date,
    rows: list,
    totals: {
      inflow: sum((row) => row.inflow),
      outflow: sum((row) => row.outflow),
      returned: sum((row) => row.returned),
      total: sum((row) => row.total),
    },
  }
}

/** One day of movement, per item and production date, with the day's totals. */
export interface DispatchDailyRange {
  from: string
  to: string
  days: DispatchDailyReport[]
}

/**
 * The same sheet for each day in the range that had movements: the mock answers
 * 06-12 and 08-12 for a week that also holds the empty 07-12, so the gap a real
 * range leaves is visible without reading the code.
 */
export const fetchDispatchDailyRange = (from: string, to: string) => {
  if (!(MOCKS_ENABLED && isMock())) return call<DispatchDailyRange>(`/reports/dispatch-daily?from=${from}&to=${to}`)
  const dates = [...new Set(MOCK_DECEMBER_MOVEMENTS.map((movement) => movement.date))]
    .filter((date) => date >= from && date <= to)
    .sort()
  return Promise.resolve({ from, to, days: dates.map(mockSheet) })
}

export const fetchDispatchDaily = (date: string) =>
  MOCKS_ENABLED && isMock() ? Promise.resolve(mockSheet(date)) : call<DispatchDailyReport>(`/reports/dispatch-daily?date=${date}`)

export type ItemMovementRow = {
  id: string
  type: string
  movementDate: string
  qty: string
  permitNo: string | null
  /** The permit this movement came from, so the row can open it. Null for a
   *  movement that was never on a permit (an opening balance, an adjustment). */
  permitId?: string | null
  reason: string | null
}

/**
 * The demo ledger rows, built when asked for rather than at import.
 *
 * A top-level array built with `.filter(...).map(...)` is a call the bundler
 * cannot prove has no side effects, so it keeps it and the fixture it reads even
 * in a production build. Built inside the branch that only a dev build can take,
 * both go when the flag is folded to false.
 */
function mockItemMovements(): Record<string, ItemMovementRow[]> {
  return {
  // The December rows are the same movements the daily sheet shows, so the item
  // panel and the sheet cannot disagree; the November rows are there to page
  // through, which is what the ledger's show-more is for.
  'it-1': [
    ...MOCK_DECEMBER_MOVEMENTS.filter((movement) => movement.itemCode === 'CHK-01').map((movement, index) => ({
      id: `im-dec-${index + 1}`,
      type: movement.type,
      movementDate: movement.date,
      qty: String(movement.qty),
      permitNo: movement.permitNo,
      reason: null,
    })),
    ...Array.from({ length: 32 }, (_, index) => ({
      id: `im-${index + 1}`,
      type: index % 3 === 0 ? 'inflow' : 'outflow',
      // Counted back from 30 November: the day in the string used to run past
      // the end of the month and printed 32-11.
      movementDate: new Date(Date.UTC(2026, 10, 30) - index * 86_400_000).toISOString().slice(0, 10),
      qty: String(10 + index),
      permitNo: index % 3 === 0 ? null : String(1040 + index),
      reason: null,
    })),
  ].sort((a, b) => b.movementDate.localeCompare(a.movementDate)),
  }
}

/** This item's own ledger rows, in and out, newest first. */
export const fetchItemMovements = (itemId: string, limit = 20) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve((mockItemMovements()[itemId] ?? []).slice(0, limit))
    : call<{ data?: Array<Record<string, unknown>> }>(`/movements?itemId=${itemId}&limit=${limit}`).then(
        (body) =>
          (body.data ?? []).map((row) => ({
            id: String(row.id ?? ''),
            type: String(row.type ?? ''),
            movementDate: String(row.movementDate ?? ''),
            qty: String(row.qty ?? '0'),
            permitNo: (row.permitNo as string | null) ?? null,
            reason: (row.reason as string | null) ?? null,
          })),
      )

/**
 * The items a picker offers: all of them, not the first two hundred.
 *
 * It swept nothing before, so a catalogue past 200 items lost its tail in
 * dispatch, in the chamber add form and in the movements filter, silently.
 */
export const fetchItemOptions = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_ITEMS)
    : fetchItemSweep().then((sweep) =>
        sweep.rows.map((row) => ({
          id: row.id,
          code: row.code,
          nameAr: row.nameAr,
          categoryNameAr: row.categoryNameAr ?? '',
          shelfLifeMonths: row.shelfLifeMonths,
        })),
      )
