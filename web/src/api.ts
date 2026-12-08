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
