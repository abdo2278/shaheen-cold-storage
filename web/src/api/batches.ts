/**
 * Batches: what is in stock, when it expires, and the corrections made to
 * a batch after the fact.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

export interface BatchView {
  batchId: string
  /** The item this batch holds, so a screen can ask "where does this item sit?". */
  itemId: string
  itemCode: string
  itemName: string
  itemNameEn: string
  chamberName: string
  chamberNameEn: string
  productionDate: string
  expiryDate: string
  /** This batch's own balance, and the only stock a dispatch against it can use. */
  availableQty: number
  /** How close this batch is to its expiry date, as the server's own thresholds
   *  say. Optional because a batch the phone just built from the form has not
   *  been ranked by the server yet. */
  band?: BatchBand
}

export const MOCK_BATCHES: BatchView[] = [
  {
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    itemId: 'it-1',
    itemCode: 'CHK-01',
    itemName: 'دجاج مجمد',
    itemNameEn: 'Frozen chicken',
    chamberName: '3',
    chamberNameEn: '3',
    productionDate: '2026-11-01',
    expiryDate: '2027-03-14',
    availableQty: 240,
  },
  {
    batchId: '9f1c1c7e-0000-4000-8000-000000000002',
    itemId: 'it-1',
    itemCode: 'CHK-01',
    itemName: 'دجاج مجمد',
    itemNameEn: 'Frozen chicken',
    chamberName: '3',
    chamberNameEn: '3',
    productionDate: '2026-09-12',
    expiryDate: '2027-01-20',
    availableQty: 180,
  },
]

/**
 * The batches the storekeeper can draw from, each with its own balance.
 *
 * A batch is its own unit: the request names one batch and takes from that
 * batch's balance only, so this returns every batch as a row and nothing here
 * ranks them. The list arrives in creation order (the API default) and the dates
 * are shown so the choice is his, not the system's.
 */
function toBatchView(row: Record<string, unknown>): BatchView {
  return {
    batchId: String(row.id ?? ''),
    itemId: String(row.itemId ?? ''),
    itemCode: String(row.itemCode ?? ''),
    itemName: String(row.itemNameAr ?? ''),
    itemNameEn: String(row.itemNameEn ?? row.itemNameAr ?? ''),
    chamberName: String(row.warehouseCode ?? ''),
    chamberNameEn: String(row.warehouseCode ?? ''),
    productionDate: String(row.productionDate ?? ''),
    expiryDate: String(row.expiryDate ?? ''),
    availableQty: Number(row.qtyOnHand ?? 0),
    // The server ranks the batch; the screen only shows it. Without this the
    // batch that expires in nine days looked exactly like the one that expires
    // in two months, and the fresher one was listed first.
    band: (row.band as BatchBand | undefined) ?? 'ok',
  }
}

/**
 * Every batch a screen may offer, not the first page of them.
 *
 * The server pages at 30 by default and at 200 at most. This used to ask once, so
 * a picker showed the first 30 of roughly 294 batches: an item whose batches all
 * sat past that page simply was not in the list, and the screen looked as if the
 * chamber did not hold it (owner's bug list, 2026-12-18). Asking for page 1 of
 * 200 and stopping is the same bug with a bigger number, so this walks the pages
 * until the count the server reports is in hand.
 *
 * `complete` is false only when a shop has grown past `maxPages` pages of stock:
 * the screens that show a choice say "showing X of Y" when it is, rather than
 * quietly offering a part of the list.
 */
export interface BatchSweep {
  rows: BatchRecord[]
  /** How many batches the same filters match, as the server counts them. */
  total: number
  complete: boolean
}

/** The server's own maximum page. */
export const BATCH_PAGE_LIMIT = 200

/** Twenty-five pages is five thousand batches; past that a screen needs a search. */
export const BATCH_MAX_PAGES = 25

export async function fetchBatchSweep(
  filters: {
    band?: string
    hasStock?: boolean
    itemId?: string
    warehouseId?: string
    expiryDate?: string
  } = {},
  options: { pageLimit?: number; maxPages?: number } = {},
): Promise<BatchSweep> {
  const pageLimit = options.pageLimit ?? BATCH_PAGE_LIMIT
  const maxPages = options.maxPages ?? BATCH_MAX_PAGES
  const rows: BatchRecord[] = []
  let total = 0
  for (let page = 1; page <= maxPages; page += 1) {
    const answer = await fetchBatchPage({ ...filters, limit: pageLimit, page })
    total = Math.max(total, answer.total)
    rows.push(...answer.rows)
    // A short page is the last page, whatever the count says: the rows are the
    // truth, and a wrong count must not send this into another request.
    if (answer.rows.length < pageLimit) return { rows, total, complete: true }
    if (rows.length >= total) return { rows, total, complete: true }
  }
  return { rows, total, complete: rows.length >= total }
}

/** What a picker needs: the batches, and whether it has all of them. */
export interface BatchChoices {
  rows: BatchView[]
  /** How many batches hold stock, as the server counts them. */
  total: number
  /** False only when the shop has outgrown the sweep; the screen then says so. */
  complete: boolean
}

/** A batch the screen can read, from the record the page endpoint sends. */
function toView(record: BatchRecord): BatchView {
  return {
    batchId: record.id,
    itemId: record.itemId,
    itemCode: record.itemCode,
    itemName: record.itemNameAr,
    itemNameEn: record.itemNameEn ?? record.itemNameAr,
    chamberName: record.warehouseCode,
    chamberNameEn: record.warehouseCode,
    productionDate: record.productionDate,
    expiryDate: record.expiryDate,
    availableQty: record.qtyOnHand,
    band: record.band,
  }
}

export async function fetchBatches(): Promise<BatchChoices> {
  // ?empty=1 is the same sort of screenshot affordance as ?mock=1: the screen the
  // storekeeper sees on a day when nothing has a balance.
  if (MOCKS_ENABLED && isMock() && new URLSearchParams(window.location.search).has('empty')) {
    return { rows: [], total: 0, complete: true }
  }
  if (MOCKS_ENABLED && isMock()) return { rows: MOCK_BATCHES, total: MOCK_BATCHES.length, complete: true }
  // Through the page endpoint and every page of it: this used to fetch without
  // the bearer token (every request came back 401, so the permit draft's batch
  // picker stayed empty) and then, once that was fixed, without a limit (the
  // first 30 batches of 294, so most items were missing from the picker).
  const sweep = await fetchBatchSweep({ hasStock: true })
  return { rows: sweep.rows.map(toView), total: sweep.total, complete: sweep.complete }
}

/**
 * Every batch of one item, zero balances included.
 *
 * An inbound permit is how stock arrives, so the chamber that holds the item and
 * has run out is exactly where the next cartons go. `hasStock=true` hides those,
 * which is right for a dispatch and wrong for a receipt, so this asks for the
 * item's batches and lets the screen show المتاح as 0.
 */
export const fetchItemBatches = async (itemId: string): Promise<BatchView[]> => {
  if (MOCKS_ENABLED && isMock()) return MOCK_BATCHES.filter((batch) => batch.itemId === itemId)
  // Every page: an item with more than one page of batches was offering the
  // first 200 of them to the receipt's picker.
  return (await fetchBatchSweep({ itemId })).rows.map(toView)
}

/**
 * The batches of one item inside one chamber, for the adjustment form the
 * chamber detail opens. An item row there is a total across batches, so the
 * form has to name the batch it is correcting.
 */
/**
 * The band the server would give this expiry date, for the mock only.
 *
 * The real numbers come from settings (30/60/90 until an admin changes them,
 * src/lib/expiry.ts), so this mirrors the default and nothing else: a demo
 * without an API should not disagree with the product about a date.
 */
function mockBand(expiryDate: string): BatchBand {
  const days = Math.round((Date.parse(`${expiryDate}T00:00:00Z`) - Date.now()) / 86_400_000)
  if (days < 0) return 'expired'
  if (days <= 30) return 'red'
  if (days <= 60) return 'orange'
  if (days <= 90) return 'yellow'
  return 'ok'
}

export const fetchBatchesFor = (itemId: string, warehouseId: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(
        MOCK_BATCH_RECORDS.filter(
          (record) => record.itemId === itemId && record.warehouseId === warehouseId && record.qtyOnHand > 0,
        ).map((record) => ({
          batchId: record.id,
          itemId: record.itemId,
          itemCode: record.itemCode,
          itemName: record.itemNameAr,
          itemNameEn: record.itemNameEn ?? record.itemNameAr,
          chamberName: record.warehouseCode,
          chamberNameEn: record.warehouseCode,
          productionDate: record.productionDate,
          expiryDate: record.expiryDate,
          availableQty: record.qtyOnHand,
          band: mockBand(record.expiryDate),
        })),
      )
    : fetchBatchSweep({ hasStock: true, itemId, warehouseId }).then((body) => body.rows.map(toView))

/**
 * الدفعات: every batch with its own balance, its own dates and its own band.
 *
 * A batch is the unit stock actually sits in: the chamber and the item are
 * labels on it, the production date decides its expiry, and its balance is the
 * only stock a dispatch against it can use. The list is read-only here; what
 * changes a balance is a movement.
 */
export type BatchBand = 'ok' | 'green' | 'yellow' | 'orange' | 'red' | 'expired'

export interface BatchRecord {
  id: string
  warehouseId: string
  warehouseCode: string
  itemId: string
  itemCode: string
  itemNameAr: string
  itemNameEn: string | null
  productionDate: string
  expiryDate: string
  shelfLifeMonths: number
  qtyOnHand: number
  band: BatchBand
}

export interface BatchMovement {
  id: string
  type: string
  movementDate: string
  qty: string
  permitNo: string | null
  /** The permit this movement came from, so the row can open it. */
  permitId?: string | null
  storekeeperName: string | null
  receiverName: string | null
  reason: string | null
}

/**
 * The demo batches, and each one's own movements.
 *
 * These have to agree with themselves: the card shows a balance beside the
 * movements that produced it, and a storekeeper reads the two together. So every
 * batch here carries movements whose sum is exactly its qtyOnHand, its expiry is
 * its production date plus the shelf life printed on the card, and its band
 * matches the days left today. Hand-written numbers that do not add up teach a
 * reader to distrust the screen.
 */
const MOCK_BATCH_RECORDS: BatchRecord[] = [
  { id: 'bt-1', warehouseId: 'w-3', warehouseCode: 'CH-3', itemId: 'it-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', itemNameEn: 'Frozen chicken', productionDate: '2026-11-01', expiryDate: '2027-11-01', shelfLifeMonths: 12, qtyOnHand: 180, band: 'ok' },
  { id: 'bt-2', warehouseId: 'w-3', warehouseCode: 'CH-3', itemId: 'it-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', itemNameEn: 'Frozen chicken', productionDate: '2025-12-20', expiryDate: '2026-12-20', shelfLifeMonths: 12, qtyOnHand: -7, band: 'red' },
  { id: 'bt-3', warehouseId: 'w-3', warehouseCode: 'CH-3', itemId: 'it-2', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', itemNameEn: 'Beef', productionDate: '2026-10-20', expiryDate: '2027-07-20', shelfLifeMonths: 9, qtyOnHand: 30, band: 'ok' },
  { id: 'bt-4', warehouseId: 'w-5', warehouseCode: 'CH-5', itemId: 'it-2', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', itemNameEn: 'Beef', productionDate: '2026-04-20', expiryDate: '2027-01-20', shelfLifeMonths: 9, qtyOnHand: 90, band: 'orange' },
  { id: 'bt-5', warehouseId: 'w-1', warehouseCode: 'CH-1', itemId: 'it-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', itemNameEn: 'Frozen chicken', productionDate: '2026-11-01', expiryDate: '2027-11-01', shelfLifeMonths: 12, qtyOnHand: 240, band: 'ok' },
  { id: 'bt-6', warehouseId: 'w-1', warehouseCode: 'CH-1', itemId: 'it-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', itemNameEn: 'Frozen chicken', productionDate: '2026-01-05', expiryDate: '2027-01-05', shelfLifeMonths: 12, qtyOnHand: 12, band: 'red' },
]

const MOCK_BATCH_MOVEMENTS: Record<string, BatchMovement[]> = {
  'bt-1': [
    { id: 'bm-1a', type: 'inflow', movementDate: '2026-11-01', qty: '200.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
    { id: 'bm-1b', type: 'outflow', movementDate: '2026-12-02', qty: '20.000', permitNo: '1039', storekeeperName: 'storekeeper', receiverName: 'مستلم تجريبي', reason: null },
  ],
  'bt-2': [
    { id: 'bm-2a', type: 'inflow', movementDate: '2025-12-20', qty: '100.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
    { id: 'bm-2b', type: 'outflow', movementDate: '2026-12-05', qty: '107.000', permitNo: '1041', storekeeperName: 'storekeeper', receiverName: 'مستلم تجريبي', reason: null },
  ],
  'bt-3': [
    { id: 'bm-3a', type: 'inflow', movementDate: '2026-10-20', qty: '40.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
    { id: 'bm-3b', type: 'outflow', movementDate: '2026-11-28', qty: '10.000', permitNo: '1040', storekeeperName: 'storekeeper', receiverName: 'مستلم تجريبي', reason: null },
  ],
  'bt-4': [
    { id: 'bm-4a', type: 'inflow', movementDate: '2026-04-20', qty: '120.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
    { id: 'bm-4b', type: 'outflow', movementDate: '2026-12-07', qty: '30.000', permitNo: '1043', storekeeperName: 'storekeeper', receiverName: 'مستلم تجريبي', reason: null },
  ],
  'bt-5': [
    { id: 'bm-5a', type: 'inflow', movementDate: '2026-11-01', qty: '240.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
  ],
  'bt-6': [
    { id: 'bm-6a', type: 'inflow', movementDate: '2026-01-05', qty: '20.000', permitNo: null, storekeeperName: 'admin', receiverName: null, reason: 'رصيد افتتاحي' },
    { id: 'bm-6b', type: 'outflow', movementDate: '2026-09-10', qty: '8.000', permitNo: '1042', storekeeperName: 'storekeeper', receiverName: 'مستلم تجريبي', reason: null },
  ],
}

export const createBatch = (body: {
  warehouseId: string
  itemId: string
  productionDate: string
  openingQty: number
  note?: string
}) => {
  if (MOCKS_ENABLED && isMock()) {
    return Promise.resolve({ id: `bt-${Date.now()}`, warehouseId: body.warehouseId, itemId: body.itemId })
  }
  return call<Record<string, unknown>>('/batches', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** One page of batches, with the marker that asks for the next one. */
export interface BatchPage {
  rows: BatchRecord[]
  nextCursor: string | null
  /** How many batches the same filters match, for the page line. */
  total: number
}

function mapBatchRows(body: { data?: Array<Record<string, unknown>> }): BatchRecord[] {
  return (body.data ?? []).map((row) => ({
    id: String(row.id ?? ''),
    warehouseId: String(row.warehouseId ?? ''),
    warehouseCode: String(row.warehouseCode ?? ''),
    itemId: String(row.itemId ?? ''),
    itemCode: String(row.itemCode ?? ''),
    itemNameAr: String(row.itemNameAr ?? ''),
    itemNameEn: (row.itemNameEn as string | null) ?? null,
    productionDate: String(row.productionDate ?? ''),
    expiryDate: String(row.expiryDate ?? ''),
    shelfLifeMonths: Number(row.shelfLifeMonths ?? 0),
    qtyOnHand: Number(row.qtyOnHand ?? 0),
    band: (row.band as BatchBand) ?? 'ok',
  }))
}

/**
 * A page of batches. The item and the expiry date are sent to the server: one
 * item with one expiry date is one batch, and filtering a page in the browser
 * would hide a batch that sits past it.
 */
export const fetchBatchPage = (
  filters: {
    band?: string
    hasStock?: boolean
    itemId?: string
    warehouseId?: string
    expiryDate?: string
    cursor?: string
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<BatchPage> => {
  if (MOCKS_ENABLED && isMock()) {
    const rows = MOCK_BATCH_RECORDS.filter(
      (row) =>
        (filters.itemId === undefined || row.itemId === filters.itemId) &&
        (filters.warehouseId === undefined || row.warehouseId === filters.warehouseId) &&
        (filters.expiryDate === undefined || row.expiryDate === filters.expiryDate) &&
        (filters.band === undefined || row.band === filters.band) &&
        (filters.hasStock !== true || row.qtyOnHand > 0),
    )
    return Promise.resolve({ rows, nextCursor: null, total: rows.length })
  }
  const params = new URLSearchParams({
    limit: String(filters.limit ?? 30),
    page: String(filters.page ?? 1),
  })
  if (filters.band !== undefined) params.set('band', filters.band)
  if (filters.hasStock === true) params.set('hasStock', 'true')
  if (filters.itemId !== undefined) params.set('itemId', filters.itemId)
  if (filters.warehouseId !== undefined) params.set('warehouseId', filters.warehouseId)
  if (filters.expiryDate !== undefined) params.set('expiryDate', filters.expiryDate)
  if (filters.cursor !== undefined) params.set('cursor', filters.cursor)
  return call<{
    data?: Array<Record<string, unknown>>
    nextCursor?: string | null
    page?: { total?: number }
  }>(`/batches?${params.toString()}`).then((body) => {
    const rows = mapBatchRows(body)
    return { rows, nextCursor: body.nextCursor ?? null, total: body.page?.total ?? rows.length }
  })
}

/** Every batch that matches, for the screens that show a list rather than a page. */
export const fetchBatchRecords = async (
  filters: { band?: string; hasStock?: boolean; itemId?: string; warehouseId?: string; expiryDate?: string; limit?: number } = {},
): Promise<BatchRecord[]> => {
  // An explicit limit is a caller that wants a page. Without one the answer has
  // to be every batch that matches: the dispatch screen's item list was built
  // from the first 200 batches of a shop that holds 294, so the items whose
  // batches sat past that page were not offered at all.
  if (filters.limit !== undefined) return (await fetchBatchPage({ ...filters, limit: filters.limit })).rows
  return (await fetchBatchSweep(filters)).rows
}

/**
 * Correcting a batch that was received wrong: its production date, or the chamber
 * it sits in, with a reason. The server recomputes the expiry from the shelf life
 * in force on the new date, so the screen never sends one. The ledger is not
 * touched: the cartons did not move, only what the label on them says.
 */
export const correctBatch = (
  id: string,
  input: { productionDate?: string; warehouseId?: string; reason: string },
): Promise<void> => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve()
  return call<unknown>(`/batches/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  }).then(() => undefined)
}

/**
 * الأصناف الراكدة: the batches that still hold stock and have had nothing leave
 * them for N days, read next to their expiry. Read-only, and N is a setting the
 * server applies, so the screen never picks the number itself.
 */
export interface SlowMovingRow {
  batchId: string
  itemId: string
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qty: number
  /** The last day stock left this batch; null when nothing ever left it. */
  lastOutflowDate: string | null
  daysWithoutOutflow: number
  daysToExpiry: number
}

export interface SlowMovingReport {
  /** The N the list was read with, so the screen can say what it means. */
  days: number
  rows: SlowMovingRow[]
}

export const fetchSlowMoving = (asOf: string): Promise<SlowMovingReport> => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ days: 60, rows: [] })
  return call<{ days?: number; data?: Array<Record<string, unknown>> }>(
    `/reports/slow-stock?asOf=${asOf}`,
  ).then((body) => ({
    days: Number(body.days ?? 60),
    rows: (body.data ?? []).map((row) => ({
      batchId: String(row.batchId ?? ''),
      itemId: String(row.itemId ?? ''),
      chamberCode: String(row.chamberCode ?? ''),
      itemCode: String(row.itemCode ?? ''),
      itemNameAr: String(row.itemNameAr ?? ''),
      productionDate: String(row.productionDate ?? ''),
      expiryDate: String(row.expiryDate ?? ''),
      qty: Number(row.qty ?? 0),
      lastOutflowDate: (row.lastOutflowDate as string | null) ?? null,
      daysWithoutOutflow: Number(row.daysWithoutOutflow ?? 0),
      daysToExpiry: Number(row.daysToExpiry ?? 0),
    })),
  }))
}

/** One page of a batch's movements, newest first. */
export interface BatchMovementPage {
  rows: BatchMovement[]
  nextCursor: string | null
}

export const fetchBatchMovements = (
  batchId: string,
  limit = 50,
  cursor?: string,
): Promise<BatchMovementPage> => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ rows: MOCK_BATCH_MOVEMENTS[batchId] ?? [], nextCursor: null })
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor !== undefined) params.set('cursor', cursor)
  return call<{ data?: Array<Record<string, unknown>>; nextCursor?: string | null }>(
    `/batches/${batchId}/movements?${params.toString()}`,
  ).then((body) => ({
    rows: (body.data ?? []).map((row) => ({
      id: String(row.id ?? ''),
      type: String(row.type ?? ''),
      movementDate: String(row.movementDate ?? ''),
      qty: String(row.qty ?? '0'),
      permitNo: (row.permitNo as string | null) ?? null,
      permitId: (row.permitId as string | null) ?? null,
      storekeeperName: (row.storekeeperUsername as string | null) ?? (row.storekeeperName as string | null) ?? null,
      receiverName: (row.receiverName as string | null) ?? null,
      reason: (row.reason as string | null) ?? null,
    })),
    nextCursor: body.nextCursor ?? null,
  }))
}
