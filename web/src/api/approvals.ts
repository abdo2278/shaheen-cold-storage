/**
 * Submissions on their way in, and the approvals waiting on a decision.
 */
import type { OutboxItem } from '../outbox'
import { MOCKS_ENABLED, API, authHeaders, call, fetchAuthed, isMock, refreshOnce } from './core'
import { MOCK_PERMITS } from './permits'
import type { PermitQueueRow } from './queue'

export interface SendResult {
  status: number
  body: Record<string, unknown>
}

/**
 * The destination list, read once and offered on the forms.
 *
 * `GET /destinations` is the one list every screen picks from, so a destination
 * recorded on a dispatch is the same row a report groups by. The forms send the
 * id; nothing types a name into the ledger any more.
 */

/**
 * Sends one outbox item. Returns the status and body so the outbox can tell a
 * conflict (409) from a network failure (throw) from success.
 */
export async function sendSubmission(item: OutboxItem): Promise<SendResult> {
  if (MOCKS_ENABLED && isMock()) {
    // In mock mode a dispatch bigger than the mock balance "conflicts", so the
    // conflict screen can be reached by hand as well as by the ?screen=conflict URL.
    const lines = (item.payload.lines as Array<{ qty?: number }> | undefined) ?? []
    const qty = lines.reduce((sum, line) => sum + Number(line.qty ?? 0), 0)
    // A number the mock register already holds is refused the way the API
    // refuses it, envelope and all, so the duplicate card can be reached from
    // the form and not only from a fixture URL.
    const permitNo = String((item.payload as { permitNo?: unknown }).permitNo ?? '')
    if (MOCK_PERMITS.some((permit) => permit.permitNo === permitNo)) {
      return {
        status: 409,
        body: {
          error: {
            code: 'PERMIT_DUPLICATE',
            message: `Permit ${permitNo} already exists for 2026`,
            details: { permitNo },
          },
        },
      }
    }
    if (qty > 200) {
      return {
        status: 409,
        body: { code: 'CONFLICT', reason: 'BATCH_CHANGED', requestedQty: qty, currentQty: 180 },
      }
    }
    return { status: 201, body: { id: 'mock-permit', status: 'approved' } }
  }
  // One request for the whole dispatch: the permit, its lines and the decision.
  //
  // It carries the session like every other call. It did not: this was the one
  // request in the app that went out without the bearer token, so the server
  // answered 401 and the outbox kept the dispatch waiting forever (2026-12-10).
  const post = (): Promise<Response> =>
    fetch(`${API}/dispatch`, {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders({ 'content-type': 'application/json', 'idempotency-key': item.clientUuid }),
      body: JSON.stringify(item.payload),
    })

  let response = await post()
  if (response.status === 401) {
    // An access token lives 15 minutes; a dispatch typed in a chamber can wait
    // longer than that, and a password reset ends every session. Refresh once
    // and send the same uuid again: the server dedupes on it, so a retry can
    // never post the same movement twice.
    const refreshed = await refreshOnce().catch(() => null)
    if (refreshed !== null) response = await post()
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { status: response.status, body }
}

export interface PendingApproval {
  id: string
  /** A permit is one document with its lines; an old submission is one batch. */
  kind: 'permit' | 'submission'
  batchCode: string
  qty: number
  lines: number
  requestedBy: string
  permitNo: string
  createdAt: string
  /* What the queue row already says about the document, so the card can name the
     item, the chamber and the destination without a second read. A permit can
     span chambers, so the first two are lists joined for the card. */
  items: string[]
  chambers: string[]
  destination: string | null
}

export async function fetchPendingApprovals(): Promise<PendingApproval[]> {
  if (MOCKS_ENABLED && isMock() && new URLSearchParams(window.location.search).has('empty')) return []
  if (MOCKS_ENABLED && isMock()) {
    return [
      { id: 'permit-1', kind: 'permit', batchCode: 'CH-3', qty: 40, lines: 2, requestedBy: 'store1', permitNo: 'P-88421', createdAt: '2026-12-08T12:40:00Z', items: ['دجاج مجمد'], chambers: ['CH-1'], destination: 'فرع المعادي' },
      { id: 'sub-2', kind: 'submission', batchCode: 'B-2408', qty: 120, lines: 1, requestedBy: 'store1', permitNo: 'P-88422', createdAt: '2026-12-08T13:05:00Z', items: ['لحم بقري'], chambers: ['CH-3'], destination: null },
    ]
  }
  // A permit with its lines is what waits for a decision now. Rows recorded
  // before that still wait in the old table, so both are read and both are shown.
  const [permits, legacy] = await Promise.all([
    call<{ data: PermitQueueRow[] }>('/permits/queue'),
    fetchAuthed('/submissions?status=pending')
      .then(async (response) => {
        if (!response.ok) return [] as Array<Record<string, unknown>>
        const body = (await response.json()) as { submissions?: Array<Record<string, unknown>> }
        return body.submissions ?? []
      })
      .catch(() => [] as Array<Record<string, unknown>>),
  ])
  return [
    ...permits.data.map((row) => ({
      id: row.id,
      kind: 'permit' as const,
      batchCode: row.permitNo,
      qty: Number(row.qtyTotal),
      lines: row.lineCount,
      requestedBy: row.storekeeperName ?? '',
      permitNo: row.permitNo,
      createdAt: row.createdAt ?? '',
      items: row.itemNames ?? [],
      chambers: row.chamberCodes ?? [],
      destination: row.destinationName ?? null,
    })),
    ...legacy.map((row) => ({
      id: String(row.id),
      kind: 'submission' as const,
      batchCode: String(row.batch_code ?? ''),
      qty: Number(row.qty ?? 0),
      lines: 1,
      requestedBy: String(row.requested_by_name ?? ''),
      permitNo: String(row.permit_no ?? ''),
      createdAt: String(row.created_at ?? ''),
      items: row.item_name !== undefined ? [String(row.item_name)] : [],
      chambers: row.batch_code !== undefined ? [String(row.batch_code)] : [],
      destination: row.destination_name === undefined ? null : String(row.destination_name),
    })),
  ]
}

export async function decide(
  kind: 'permit' | 'submission',
  id: string,
  action: 'approve' | 'reject',
  reason?: string,
): Promise<void> {
  if (MOCKS_ENABLED && isMock()) return
  // A permit is decided as a document: the server writes every line or none.
  const path = kind === 'permit' ? `/permits/${id}/${action}` : `/submissions/${id}/${action}`
  const body = action === 'reject' ? { reason: reason ?? '' } : reason ? { note: reason } : {}
  // Through call(), like every other request: it carries the bearer token and it
  // retries once after a refresh. This built its own fetch, so approving a permit
  // went out with no authorization header at all and came back 401.
  await call<void>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export interface UploadedScan {
  id: string
  kind: string
  byteSize: number
  relativePath: string
  sha256: string
}

/** Upload a compressed paper-permit photo to a submission (field name: 'file'). */
export async function uploadSubmissionAttachment(submissionId: string, file: File): Promise<UploadedScan> {
  if (MOCKS_ENABLED && isMock()) {
    return { id: 'mock-scan', kind: 'permit_scan', byteSize: file.size, relativePath: 'mock.jpg', sha256: 'mock' }
  }
  const form = new FormData()
  form.append('file', file, file.name)
  const response = await fetchAuthed(`/submissions/${encodeURIComponent(submissionId)}/attachments`, {
    method: 'POST',
    body: form,
  })
  if (!response.ok) {
    throw new Error(`Attachment upload failed (${response.status})`)
  }
  return (await response.json()) as UploadedScan
}
