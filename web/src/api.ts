/**
 * The one place that talks to the API.
 *
 * Every call sends the session cookie (credentials: 'include') and never retries
 * on its own: retries are the outbox's job, because only the outbox knows the
 * client uuid that makes a retry safe.
 *
 * Mock mode (`?mock=1`) answers from fixtures instead of the network. It exists
 * so the interface can be opened and looked at without a database, which is how
 * the screens were screenshotted for the phase report. It is off unless the
 * query string asks for it.
 */
import type { OutboxItem } from './outbox'

const API = '/api/v1'

export const isMock = () => new URLSearchParams(window.location.search).has('mock')

export interface BatchView {
  batchId: string
  itemName: string
  itemNameEn: string
  chamberName: string
  chamberNameEn: string
  productionDate: string
  expiryDate: string
  /** This batch's own balance, and the only stock a dispatch against it can use. */
  availableQty: number
}

const MOCK_BATCHES: BatchView[] = [
  {
    batchId: '9f1c1c7e-0000-4000-8000-000000000001',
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
export async function fetchBatches(): Promise<BatchView[]> {
  // ?empty=1 is the same sort of screenshot affordance as ?mock=1: the screen the
  // storekeeper sees on a day when nothing has a balance.
  if (isMock() && new URLSearchParams(window.location.search).has('empty')) return []
  if (isMock()) return MOCK_BATCHES
  const response = await fetch(`${API}/batches?hasStock=true`, { credentials: 'include' })
  if (!response.ok) throw new Error(`batch lookup failed: ${response.status}`)
  const body = (await response.json()) as { data?: Array<Record<string, unknown>> }
  return (body.data ?? []).map((row) => ({
    batchId: String(row.id ?? ''),
    itemName: String(row.itemNameAr ?? ''),
    itemNameEn: String(row.itemNameEn ?? row.itemNameAr ?? ''),
    chamberName: String(row.warehouseCode ?? ''),
    chamberNameEn: String(row.warehouseCode ?? ''),
    productionDate: String(row.productionDate ?? ''),
    expiryDate: String(row.expiryDate ?? ''),
    availableQty: Number(row.qtyOnHand ?? 0),
  }))
}

export interface SendResult {
  status: number
  body: Record<string, unknown>
}

/**
 * Sends one outbox item. Returns the status and body so the outbox can tell a
 * conflict (409) from a network failure (throw) from success.
 */
export async function sendSubmission(item: OutboxItem): Promise<SendResult> {
  if (isMock()) {
    // In mock mode every third carton count "conflicts", so the conflict screen
    // can be reached by hand as well as by the seeded ?screen=conflict URL.
    const qty = Number(item.payload.qty ?? 0)
    if (qty > 200) {
      return {
        status: 409,
        body: { code: 'CONFLICT', reason: 'BATCH_CHANGED', requestedQty: qty, currentQty: 180 },
      }
    }
    return { status: 201, body: { id: 'mock-submission', status: 'pending_approval' } }
  }
  const response = await fetch(`${API}/submissions`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'idempotency-key': item.clientUuid },
    body: JSON.stringify(item.payload),
  })
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { status: response.status, body }
}

export interface PendingApproval {
  id: string
  batchCode: string
  qty: number
  requestedBy: string
  permitNo: string
  createdAt: string
}

export async function fetchPendingApprovals(): Promise<PendingApproval[]> {
  if (isMock() && new URLSearchParams(window.location.search).has('empty')) return []
  if (isMock()) {
    return [
      { id: 'sub-1', batchCode: 'B-2411', qty: 60, requestedBy: 'أمين المخزن', permitNo: 'P-88421', createdAt: '2026-12-08T12:40:00Z' },
      { id: 'sub-2', batchCode: 'B-2408', qty: 120, requestedBy: 'أمين المخزن', permitNo: 'P-88422', createdAt: '2026-12-08T13:05:00Z' },
    ]
  }
  const response = await fetch(`${API}/submissions?status=pending`, { credentials: 'include' })
  if (!response.ok) throw new Error(`approvals lookup failed: ${response.status}`)
  const body = (await response.json()) as { submissions?: Array<Record<string, unknown>> }
  return (body.submissions ?? []).map((row) => ({
    id: String(row.id),
    batchCode: String(row.batch_code ?? ''),
    qty: Number(row.qty ?? 0),
    requestedBy: String(row.requested_by_name ?? ''),
    permitNo: String(row.permit_no ?? ''),
    createdAt: String(row.created_at ?? ''),
  }))
}

export async function decide(id: string, action: 'approve' | 'reject', reason?: string): Promise<void> {
  if (isMock()) return
  const response = await fetch(`${API}/submissions/${id}/${action}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(reason ? { reason } : {}),
  })
  if (!response.ok) throw new Error(`${action} failed: ${response.status}`)
}

/**
 * Phase 4: the admin's queue, the reports and the audit list (plan sections
 * 7.13, 7.17 and 7.21), plus the read-only numbers the viewer role sees.
 *
 * Every one of these is a plain GET or POST with the session cookie. A 403
 * comes back as `forbidden` so a screen can say "this is not for your role"
 * instead of showing an empty table.
 */
export interface QueueRow {
  id: string
  batchId: string
  warehouseCode: string
  itemCode: string
  itemNameAr: string
  productionDate?: string
  expiryDate?: string
  qtyRequested: number
  availableQty: number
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

export interface AgingBucket {
  warehouse: string | null
  storekeeper: string | null
  count: number
  oldestHours: number
}

export interface Kpis {
  from: string
  to: string
  turnover: number | null
  avgAgeDays: number | null
  expiredValueCartons: number
  dispatchPerDay: number
}

export interface PermitGaps {
  warehouseId: string
  year: number
  sequenceStart: number | null
  sequenceEnd: number | null
  used: number
  missing: number[]
}

export interface AuditRow {
  id: string
  occurredAt: string
  actorName: string | null
  roleAtTime: string
  action: string
  entity: string
  entityId: string | null
}

export class Forbidden extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { credentials: 'include', ...init })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
  return (await response.json()) as T
}

export const fetchQueue = () =>
  isMock()
    ? Promise.resolve(mockQueue())
    : call<{ data: QueueRow[] }>('/submissions/pending').then((body) => body.data)

export const fetchAging = (hours = 24) =>
  isMock()
    ? Promise.resolve([
        { warehouse: 'CH-3', storekeeper: null, count: 1, oldestHours: 30 },
        { warehouse: 'CH-5', storekeeper: null, count: 1, oldestHours: 51 },
      ] as AgingBucket[])
    : call<{ buckets: AgingBucket[] }>(`/submissions/aging?olderThanHours=${hours}`).then((body) => body.buckets)

export const bulkApprove = (ids: string[], note?: string) =>
  isMock()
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
  call<{ rejected: number; failed: BulkFailure[] }>('/submissions/bulk-reject', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids, reason }),
  })

export const fetchKpis = (from: string, to: string) =>
  isMock()
    ? Promise.resolve({ from, to, turnover: 0.43, avgAgeDays: 41.2, expiredValueCartons: 0, dispatchPerDay: 3.1 } as Kpis)
    : call<Kpis>(`/dashboards/kpis?from=${from}&to=${to}`)

export const fetchPermitGaps = (warehouseId: string, year: number) =>
  call<PermitGaps>(`/reports/permit-gaps?warehouseId=${warehouseId}&year=${year}`)

export const fetchAudit = (params: { from?: string; to?: string; limit?: number }) => {
  const search = new URLSearchParams()
  if (params.from) search.set('from', params.from)
  if (params.to) search.set('to', params.to)
  search.set('limit', String(params.limit ?? 50))
  return call<{ data: AuditRow[]; page: { total: number } }>(`/audit?${search.toString()}`)
}

export interface SummaryRow {
  warehouseCode: string
  itemCode: string
  band: string
  cartons: number
  batches: number
}

export const fetchSummary = () =>
  isMock()
    ? Promise.resolve([
        { warehouseCode: 'CH-3', itemCode: 'CHK-01', band: 'green', cartons: 210, batches: 2 },
        { warehouseCode: 'CH-5', itemCode: 'BEEF-02', band: 'yellow', cartons: 90, batches: 1 },
      ] as SummaryRow[])
    : call<SummaryRow[]>('/inventory/summary')

/**
 * Mock fixtures for the Phase 4 screens, so the queue and the reports can be
 * opened and looked at without a database (`?mock=1`). They are never used when
 * the real API answers, and they are shaped exactly like the real responses.
 */
const MOCK_QUEUE: QueueRow[] = [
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
    receiverName: 'Ahmed',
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
    receiverName: 'Mostafa',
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
    receiverName: 'Sara',
    storekeeperUsername: 'store2',
    receivedAt: new Date(Date.now() - 51 * 3_600_000).toISOString(),
    conflictDetail: null,
  },
]

const mockQueue = () => MOCK_QUEUE

export interface ExpiryRow {
  batchId: string
  warehouseId: string
  itemId: string
  productionDate: string
  expiryDate: string
  qty: number
  daysRemaining: number
  band: string
}

export interface Reconciliation {
  date: string
  rows: { batchId: string; opening: number; inflow: number; outflow: number; adjustment: number; reversal: number; closing: number }[]
  totals: { opening: number; inflow: number; outflow: number; adjustment: number; reversal: number; closing: number }
}

export const fetchExpiry = (asOf: string) =>
  isMock()
    ? Promise.resolve([
        { batchId: 'b1', warehouseId: 'w1', itemId: 'i1', productionDate: '2026-11-01', expiryDate: '2027-03-14', qty: 240, daysRemaining: 96, band: 'green' },
        { batchId: 'b2', warehouseId: 'w1', itemId: 'i1', productionDate: '2026-09-12', expiryDate: '2026-12-20', qty: 12, daysRemaining: 12, band: 'orange' },
      ] as ExpiryRow[])
    : call<{ data: ExpiryRow[] }>(`/reports/expiry?asOf=${asOf}`).then((body) => body.data)

export const fetchReconciliation = (date: string) =>
  isMock()
    ? Promise.resolve({
        date,
        rows: [{ batchId: 'b1', opening: 100, inflow: 0, outflow: 30, adjustment: 0, reversal: 0, closing: 70 }],
        totals: { opening: 100, inflow: 0, outflow: 30, adjustment: 0, reversal: 0, closing: 70 },
      } as Reconciliation)
    : call<Reconciliation>(`/reports/reconciliation?date=${date}`)
