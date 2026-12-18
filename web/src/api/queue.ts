/**
 * The approval queue: what is waiting, how long it has waited, and the bulk
 * decisions taken on it.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

/**
 * Phase 4: the admin's queue, the reports and the audit list (plan sections
 * 7.13, 7.17 and 7.21), plus the read-only numbers the viewer role sees.
 *
 * Every one of these is a plain GET or POST with the session cookie. A 403
 * comes back as `forbidden` so a screen can say "this is not for your role"
 * instead of showing an empty table.
 */
/**
 * One line of a queued permit, with the balance of the batch it draws from.
 *
 * A permit can span chambers, so one «available» figure for the document said
 * nothing: a line could be short while another was covered. The queue carries
 * every line and its own batch's balance so the screen can show both.
 */
export interface QueuePermitLine {
  lineId: string
  itemCode: string
  itemName: string
  chamberCode: string
  qty: number
  batchId: string
  /** That batch's balance right now. */
  batchQty: number
}

export interface QueueRow {
  id: string
  /** Where the decision lands: a permit document, or an old single-batch row. */
  kind: 'permit' | 'submission'
  /** How many lines the document carries (a permit can span chambers). */
  lineCount: number
  batchId: string
  warehouseCode: string
  itemCode: string
  itemNameAr: string
  productionDate?: string
  expiryDate?: string
  qtyRequested: number
  availableQty: number
  /** Every line of a permit with its own balance; empty on a legacy row. */
  lines: QueuePermitLine[]
  permitNo: string
  receiverName: string | null
  storekeeperUsername: string
  receivedAt: string
  conflictDetail: { code?: string } | null
}

export interface BulkFailure {
  id: string
  code: string
  message: string
  available?: number
  requested?: number
}

export interface BulkApproveResult {
  bulkActionId: string
  approved: number
  failed: BulkFailure[]
  totalQty: number
  auditEntries: number
}

export const fetchQueue = () => (MOCKS_ENABLED && isMock() ? Promise.resolve(mockQueue()) : loadQueue())

/**
 * The queue reads permits first: a dispatch that needed approval is one permit
 * with its lines, and approving it writes every line. Rows recorded before the
 * permit existed are still listed, from the old table, so nothing is stranded.
 */
async function loadQueue(): Promise<QueueRow[]> {
  const [permits, legacy] = await Promise.all([
    call<{ data: PermitQueueRow[] }>('/permits/queue'),
    call<{ data: QueueRow[] }>('/submissions/pending'),
  ])
  return [
    ...permits.data.map((row) => ({
      id: row.id,
      kind: 'permit' as const,
      lineCount: row.lineCount,
      batchId: '',
      // The queue row says what the permit holds. It used to carry only a line
      // count, so the screen printed "سطر واحد" and a dash for the stock.
      warehouseCode: row.chamberCodes.join('، '),
      itemCode: row.itemCodes.join('، '),
      itemNameAr: row.itemNames.join('، '),
      qtyRequested: Number(row.qtyTotal),
      availableQty: row.availableQty,
      lines: row.lines ?? [],
      permitNo: row.permitNo,
      receiverName: row.receiverName,
      storekeeperUsername: row.storekeeperName ?? '',
      receivedAt: row.createdAt ?? '',
      conflictDetail: row.status === 'conflict' ? { code: row.conflictCode ?? 'INSUFFICIENT_STOCK' } : null,
    })),
    ...legacy.data.map((row) => ({ ...row, kind: 'submission' as const, lineCount: 1 })),
  ]
}

export interface PermitQueueRow {
  id: string
  permitNo: string
  permitDate: string | null
  status: 'draft' | 'pending' | 'approved' | 'rejected' | 'conflict'
  lineCount: number
  qtyTotal: string
  chamberCodes: string[]
  itemCodes: string[]
  itemNames: string[]
  availableQty: number
  /** Every line with the balance of its own batch, in line order. */
  lines: QueuePermitLine[]
  storekeeperName: string | null
  receiverName: string | null
  destinationName: string | null
  createdAt: string | null
  conflictCode: string | null
}

export const bulkApprove = (ids: string[], note?: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({
        bulkActionId: 'mock-bulk',
        approved: ids.length,
        failed: [],
        totalQty: ids.length * 30,
        auditEntries: ids.length + 1,
      } as BulkApproveResult)
    : call<BulkApproveResult>('/submissions/bulk-approve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids, ...(note ? { note } : {}) }),
  })

export const bulkReject = (ids: string[], reason: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ rejected: ids.length, failed: [] as BulkFailure[] })
    : call<{ rejected: number; failed: BulkFailure[] }>('/submissions/bulk-reject', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids, reason }),
  })

/** Several permits approved at once; each one is decided as a whole document. */
export const bulkApprovePermits = (ids: string[], note?: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({
        bulkActionId: 'mock-bulk-permits',
        approved: ids.length,
        failed: [] as BulkFailure[],
        totalQty: ids.length * 40,
        auditEntries: ids.length,
      } as BulkApproveResult)
    : call<{ decided: number; totalQty: number; failed: BulkFailure[] }>('/permits/bulk-approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids, ...(note ? { note } : {}) }),
      }).then((body) => ({
        bulkActionId: 'permits',
        approved: body.decided,
        failed: body.failed,
        totalQty: body.totalQty,
        auditEntries: body.decided,
      }))

export const bulkRejectPermits = (ids: string[], reason: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ rejected: ids.length, failed: [] as BulkFailure[] })
    : call<{ decided: number; failed: BulkFailure[] }>('/permits/bulk-reject', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids, reason }),
      }).then((body) => ({ rejected: body.decided, failed: body.failed }))

/**
 * Mock fixtures for the Phase 4 screens, so the queue and the reports can be
 * opened and looked at without a database (`?mock=1`). They are never used when
 * the real API answers, and they are shaped exactly like the real responses.
 */
const MOCK_QUEUE: Array<Omit<QueueRow, 'kind' | 'lineCount' | 'lines'>> = [
  {
    id: '9f1c1c7e-0000-4000-8000-000000000101',
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
    warehouseCode: 'CH-3',
    itemCode: 'CHK-01',
    itemNameAr: 'دجاج مجمد',
    productionDate: '2026-11-01',
    expiryDate: '2027-03-14',
    qtyRequested: 40,
    availableQty: 240,
    permitNo: '1042',
    receiverName: 'مستلم ١ (تجريبي)',
    storekeeperUsername: 'store1',
    receivedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    conflictDetail: null,
  },
  {
    id: '9f1c1c7e-0000-4000-8000-000000000102',
    batchId: '9f1c1c7e-0000-4000-8000-000000000002',
    warehouseCode: 'CH-3',
    itemCode: 'CHK-01',
    itemNameAr: 'دجاج مجمد',
    productionDate: '2026-09-12',
    expiryDate: '2027-01-20',
    qtyRequested: 30,
    availableQty: 12,
    permitNo: '1043',
    receiverName: 'مستلم ٢ (تجريبي)',
    storekeeperUsername: 'store1',
    receivedAt: new Date(Date.now() - 30 * 3_600_000).toISOString(),
    conflictDetail: { code: 'INSUFFICIENT_STOCK' },
  },
  {
    id: '9f1c1c7e-0000-4000-8000-000000000103',
    batchId: '9f1c1c7e-0000-4000-8000-000000000003',
    warehouseCode: 'CH-5',
    itemCode: 'BEEF-02',
    itemNameAr: 'لحم بقري',
    productionDate: '2026-10-04',
    expiryDate: '2027-04-04',
    qtyRequested: 26,
    availableQty: 90,
    permitNo: '2201',
    receiverName: 'مستلمة ٣ (تجريبي)',
    storekeeperUsername: 'store2',
    receivedAt: new Date(Date.now() - 51 * 3_600_000).toISOString(),
    conflictDetail: null,
  },
]

const mockQueue = () => [
  // A permit that needed approval: one row, two lines, decided as one document.
  // One line fits its batch, the other asks for more than its batch holds, so the
  // queue has to show both pictures on one row.
  {
    id: 'pm-q1',
    kind: 'permit' as const,
    lineCount: 2,
    batchId: '',
    warehouseCode: 'CH-3، CH-5',
    itemCode: 'CHK-01، BEEF-02',
    itemNameAr: 'دجاج مجمد، لحم بقري',
    qtyRequested: 180,
    availableQty: 18,
    lines: [
      {
        lineId: 'pm-q1-l1',
        itemCode: 'CHK-01',
        itemName: 'دجاج مجمد',
        chamberCode: 'CH-3',
        qty: 120,
        batchId: '9f1c1c7e-0000-4000-8000-000000000001',
        batchQty: 400,
      },
      {
        lineId: 'pm-q1-l2',
        itemCode: 'BEEF-02',
        itemName: 'لحم بقري',
        chamberCode: 'CH-5',
        qty: 60,
        batchId: '9f1c1c7e-0000-4000-8000-000000000003',
        batchQty: 18,
      },
    ],
    permitNo: '88421',
    receiverName: 'عميل تجريبي',
    storekeeperUsername: 'storekeeper',
    receivedAt: '2026-12-08T13:05:00Z',
    conflictDetail: null,
  },
  ...MOCK_QUEUE.map((row) => ({ ...row, kind: 'submission' as const, lineCount: 1, lines: [] })),
]
