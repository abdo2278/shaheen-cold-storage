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
import i18next from 'i18next'

const API = '/api/v1'

export const isMock = () => new URLSearchParams(window.location.search).has('mock')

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

const MOCK_BATCHES: BatchView[] = [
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

export async function fetchBatches(): Promise<BatchView[]> {
  // ?empty=1 is the same sort of screenshot affordance as ?mock=1: the screen the
  // storekeeper sees on a day when nothing has a balance.
  if (isMock() && new URLSearchParams(window.location.search).has('empty')) return []
  if (isMock()) return MOCK_BATCHES
  // Through call(): this used to fetch without the bearer token, so every
  // request came back 401 and the permit draft's batch picker stayed empty
  // however much stock the chambers held.
  const body = await call<{ data?: Array<Record<string, unknown>> }>('/batches?hasStock=true')
  return (body.data ?? []).map(toBatchView)
}

/**
 * Every batch of one item, zero balances included.
 *
 * An inbound permit is how stock arrives, so the chamber that holds the item and
 * has run out is exactly where the next cartons go. `hasStock=true` hides those,
 * which is right for a dispatch and wrong for a receipt, so this asks for the
 * item's batches and lets the screen show المتاح as 0.
 */
export const fetchItemBatches = (itemId: string): Promise<BatchView[]> =>
  isMock()
    ? Promise.resolve(MOCK_BATCHES.filter((batch) => batch.itemId === itemId))
    : call<{ data?: Array<Record<string, unknown>> }>(`/batches?itemId=${itemId}&limit=200`).then((body) =>
        (body.data ?? []).map(toBatchView),
      )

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
  if (isMock()) {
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
    const refreshed = await refreshSession().catch(() => null)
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
}

export async function fetchPendingApprovals(): Promise<PendingApproval[]> {
  if (isMock() && new URLSearchParams(window.location.search).has('empty')) return []
  if (isMock()) {
    return [
      { id: 'permit-1', kind: 'permit', batchCode: 'CH-3', qty: 40, lines: 2, requestedBy: 'store1', permitNo: 'P-88421', createdAt: '2026-12-08T12:40:00Z' },
      { id: 'sub-2', kind: 'submission', batchCode: 'B-2408', qty: 120, lines: 1, requestedBy: 'store1', permitNo: 'P-88422', createdAt: '2026-12-08T13:05:00Z' },
    ]
  }
  // A permit with its lines is what waits for a decision now. Rows recorded
  // before that still wait in the old table, so both are read and both are shown.
  const [permits, legacy] = await Promise.all([
    call<{ data: PermitQueueRow[] }>('/permits/queue'),
    fetch(`${API}/submissions?status=pending`, { credentials: 'include' }).then(async (response) => {
      if (!response.ok) return [] as Array<Record<string, unknown>>
      const body = (await response.json()) as { submissions?: Array<Record<string, unknown>> }
      return body.submissions ?? []
    }),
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
    })),
  ]
}

export async function decide(
  kind: 'permit' | 'submission',
  id: string,
  action: 'approve' | 'reject',
  reason?: string,
): Promise<void> {
  if (isMock()) return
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

export interface AgingBucket {
  warehouseId: string | null
  warehouseCode: string | null
  warehouseNameAr: string | null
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
  /** What the action wrote: the reason, the note. Present on the real server. */
  beforeJson?: unknown
  afterJson?: unknown
}

export class Forbidden extends Error {}

/**
 * A refusal from the server, as the server wrote it: a code the screen can
 * translate, the sentence it sent, and the details (counts, names). The screen
 * never shows the raw body: an Arabic screen shows Arabic.
 */
/**
 * The words a screen shows for a server error.
 *
 * The server writes its messages in English, because they also go to the log and
 * to the person running the database. The person reading the screen may read only
 * Arabic, so a screen must never print that sentence as it arrives: the code is
 * what the screen speaks from, through the same dictionary as every other string
 * in the app. A code with no entry yet falls back to the dictionary's generic
 * line, which still names the code, rather than to the English sentence
 * (owner, 2026-12-12: an Arabic screen must not show an English sentence, and
 * the same in reverse).
 */
export function errorText(code: string, fallback: string): string {
  const key = `errors.${code}`
  if (i18next.exists(key)) return i18next.t(key)
  if (i18next.exists('errors.unknown')) return i18next.t('errors.unknown', { code })
  return fallback
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details: Record<string, unknown>
  /** What the server said, in its own words, kept for the log and for support. */
  readonly serverMessage: string
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(errorText(code, message))
    this.status = status
    this.code = code
    this.details = details
    this.serverMessage = message
  }
}

/**
 * The account still has its temporary password. It is not a network fault and
 * not a missing right: the only thing the server will take is a new password.
 */
export class PasswordChangeRequired extends Error {
  constructor() {
    super('PASSWORD_CHANGE_REQUIRED')
  }
}

/** The new password broke a rule; reasons are the server's own, in English. */
export class WeakPassword extends Error {
  reasons: string[]
  constructor(reasons: string[]) {
    super('WEAK_PASSWORD')
    this.reasons = reasons
  }
}

/**
 * The session.
 *
 * The refresh token lives in an httpOnly cookie the browser sends on its own;
 * the access token lives in memory and in sessionStorage, because it has to go
 * out as a bearer header on every call and a reload should not log the office
 * out. When a call comes back 401 the client refreshes once and replays it, so
 * an expired access token is invisible to the screen.
 */
let accessToken: string | null = null
try {
  accessToken = window.sessionStorage.getItem('shaheen.accessToken')
} catch {
  accessToken = null
}

export function setAccessToken(token: string | null): void {
  accessToken = token
  try {
    if (token) window.sessionStorage.setItem('shaheen.accessToken', token)
    else window.sessionStorage.removeItem('shaheen.accessToken')
  } catch {
    // A browser with storage turned off still works for this page's lifetime.
  }
}

export function getAccessToken(): string | null {
  return accessToken
}

function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra)
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`)
  return headers
}

export interface Me {
  user: { id: string; username: string; fullName: string; role: Role; mustChangePassword?: boolean }
  role: Role
  warehouses: Array<{ id: string; code: string; nameAr: string }>
  capabilities: string[]
  /** Above this many cartons a dispatch waits for approval. Comes from settings. */
  cartonThreshold?: number
  /** Minutes without a touch before the screen locks; 0 means never. */
  idleLockMinutes?: number
}

export type Role = 'admin' | 'storekeeper' | 'viewer'

export async function login(username: string, password: string): Promise<Me> {
  let response: Response
  try {
    response = await fetch(`${API}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
  } catch (cause) {
    throw networkFailure(cause)
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    /* Errors arrive as { error: { code, message, details } }. They are thrown as
       an ApiError so the sign-in screen can name what happened: a 500 used to
       reach it as a bare message and was reported to the owner as a network
       problem, which sent him chasing his connection (2026-12-09). */
    const error = (body as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error
    throw new ApiError(
      response.status,
      error?.code ?? 'LOGIN_FAILED',
      error?.message ?? `login failed: ${response.status}`,
      error?.details ?? {},
    )
  }
  setAccessToken(String(body.accessToken ?? ''))
  // A temporary password is accepted at sign-in but nothing else is, so /auth/me
  // would answer 403. Say what is wanted instead of failing on the next call.
  if (body.mustChangePassword === true) throw new PasswordChangeRequired()
  return me()
}

/**
 * Sets the new password. The server ends every OTHER session and answers with a
 * fresh token for this one, so the caller stays signed in. The result says whether
 * that token arrived; a server that sent none leaves the caller to sign in again.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<boolean> {
  if (isMock()) return true
  const response = await fetch(`${API}/auth/change-password`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ currentPassword, newPassword }),
  })
  if (response.ok) {
    const fresh = (await response.json().catch(() => ({}))) as { accessToken?: string }
    if (typeof fresh.accessToken === 'string' && fresh.accessToken !== '') {
      setAccessToken(fresh.accessToken)
      return true
    }
    setAccessToken(null)
    return false
  }
  const body = (await response.json().catch(() => ({}))) as {
    error?: { code?: string; details?: { reasons?: string[] } | null }
  }
  const code = body.error?.code
  if (response.status === 429) throw new Error('TOO_MANY')
  if (response.status === 422 && code === 'WEAK_PASSWORD') throw new WeakPassword(body.error?.details?.reasons ?? [])
  throw new Error(String(code ?? `change failed: ${response.status}`))
}

/**
 * The idle lock's question: is this the signed-in user? Checked on the server.
 * 'ok' opens the screen, 'wrong' is a wrong password, 'many' is the rate limit,
 * 'expired' means the session itself ended while the screen sat locked.
 */
export async function confirmPassword(password: string, retried = false): Promise<'ok' | 'wrong' | 'many' | 'expired'> {
  if (isMock()) return password === 'demo' ? 'ok' : 'wrong'
  const response = await fetch(`${API}/auth/unlock`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ password }),
  })
  if (response.ok) return 'ok'
  if (response.status === 429) return 'many'
  const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } }
  if (response.status === 401 && body.error?.code === 'INVALID_CREDENTIALS') return 'wrong'
  if (response.status === 401 && !retried) {
    const refreshed = await refreshSession().catch(() => null)
    if (refreshed) return confirmPassword(password, true)
    return 'expired'
  }
  return 'expired'
}

export async function rejectPermit(permitId: string, reason: string) {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.status = 'rejected'
    permit.decisionReason = reason
    return { permit }
  }
  const result = await call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/reject`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason }),
  })
  return { permit: toPermit(result.permit) }
}

export async function refreshSession(): Promise<Me | null> {
  const response = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include' })
  if (!response.ok) {
    // The token this tab holds is not touched here. A failed refresh means the
    // refresh cookie was not sent, which happens on an install served over plain
    // http; the access token can still be perfectly good, and wiping it logged
    // the office out at every reload (owner, 2026-12-14).
    return null
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (typeof body.accessToken === 'string') setAccessToken(body.accessToken)
  return me()
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: authHeaders() })
  } finally {
    setAccessToken(null)
  }
}

/**
 * The capability set the mock answers with, per role.
 *
 * `?mock=1` alone is the admin the screenshot pages have always shown. Adding
 * `&role=storekeeper` or `&role=viewer` narrows it to that role's row of the
 * server's matrix (src/lib/capabilities.ts), so a screenshot suite can open
 * every screen each role is offered without a database. The real app never
 * reads this: `me()` asks the server.
 */
const MOCK_CAPABILITIES: Record<Role, string[]> = {
  admin: [
    'masterdata.read',
    'approval.decide',
    'export.all',
    'audit.read',
    'backup.read',
    'users.read',
    'users.manage',
    'users.deactivate',
    'settings.read',
    'settings.manage',
    'masterdata.manage',
    'destination.manage',
    'movement.create',
    'submission.create',
    'import.run',
    'adjustment.post',
    'movement.reverse',
    'count.post',
  ],
  storekeeper: [
    'masterdata.read',
    'batch.create',
    'submission.create',
    'count.post',
    'export.own',
  ],
  viewer: ['masterdata.read', 'export.all'],
}

/** Which role the mock plays; anything else is the admin it always was. */
function mockRole(): Role {
  const asked = new URLSearchParams(window.location.search).get('role')
  return asked === 'storekeeper' || asked === 'viewer' ? asked : 'admin'
}

export const me = () => {
  if (!isMock()) return call<Me>('/auth/me')
  const role = mockRole()
  return Promise.resolve({
    user: { id: 'demo', username: 'demo', fullName: 'مستخدم تجريبي', role },
    role,
    warehouses:
      role === 'storekeeper' ? [{ id: 'w-3', code: 'CH-3', nameAr: 'عنبر ٣' }] : [],
    capabilities: MOCK_CAPABILITIES[role],
  })
}

/**
 * A request whose answer never came back.
 *
 * The browser's own words for this are English ("Failed to fetch"), and they used
 * to land on the screen unchanged. This shop's connection drops where the work
 * happens, so this is the message a storekeeper meets most often, and it must not
 * claim more than it knows: the connection can die before the request leaves the
 * browser (nothing written) or after the server committed the write and before the
 * reply arrived (written). So the message says the result is unknown and asks him
 * to check the record before pressing again, because pressing again on a movement
 * would record it twice in an append-only ledger (owner, 2026-12-12).
 *
 * The dispatch screen is different and keeps its own words: the outbox holds that
 * one locally and says "في الانتظار", which is something the app does know.
 */
function networkFailure(cause: unknown): ApiError {
  return new ApiError(0, 'NETWORK_FAILED', cause instanceof Error ? cause.message : String(cause))
}

async function call<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API}${path}`, {
      credentials: 'include',
      ...init,
      headers: authHeaders(init.headers),
    })
  } catch (cause) {
    throw networkFailure(cause)
  }
  if (response.status === 401 && !retried && !isMock()) {
    const refreshed = await refreshSession().catch(() => null)
    if (refreshed) return call<T>(path, init, true)
  }
  if (response.status === 403) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> }
    }
    if (body.error?.code === 'PASSWORD_CHANGE_REQUIRED') throw new PasswordChangeRequired()
    // A 403 that names a code carries a reason a screen can say in Arabic ("this
    // chamber is not assigned to you"). Only a bare 403 is the generic "this is
    // not for your role", which stays a Forbidden for the screens that show it.
    if (body.error?.code !== undefined) {
      throw new ApiError(
        403,
        body.error.code,
        body.error.message ?? body.error.code,
        body.error.details ?? {},
      )
    }
    throw new Forbidden('forbidden')
  }
  if (!response.ok) {
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code, body.error.details ?? {})
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
      /* not our error shape: fall through to the plain failure below */
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/**
 * The permit as the server draws it: a real PDF of the إذن, every line on it,
 * not the browser's print of the page. A draft prints too, which is the point:
 * the storekeeper signs the paper before the stock moves.
 */
/** Which face a printout is drawn in: the Arabic one, or the English one. */
export type PrintLang = 'ar' | 'en'

/** The query suffix that asks for a language, empty for the Arabic default. */
function langQuery(lang: PrintLang): string {
  return lang === 'en' ? '?lang=en' : ''
}

export async function downloadPermitPdf(permitId: string, lang: PrintLang = 'ar'): Promise<void> {
  const response = await fetch(`${API}/permits/${encodeURIComponent(permitId)}/pdf${langQuery(lang)}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    let code = 'PDF_FAILED'
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        code = body.error.code
        message = body.error.message ?? code
      }
    } catch {
      /* not our error shape: keep the plain body */
    }
    throw new ApiError(response.status, code, message)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `permit-${permitId}${lang === 'en' ? '-en' : ''}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Chrome keeps the blob alive for the download it just started; a longer wait
  // would only leak it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export const fetchQueue = () => (isMock() ? Promise.resolve(mockQueue()) : loadQueue())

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

export const fetchAging = (hours = 24) =>
  isMock()
    ? Promise.resolve([
        {
          warehouseId: '00000000-0000-4000-8000-000000000003',
          warehouseCode: 'CH-3',
          warehouseNameAr: 'عنبر ٣',
          storekeeper: null,
          count: 1,
          oldestHours: 30,
        },
        {
          warehouseId: '00000000-0000-4000-8000-000000000005',
          warehouseCode: 'CH-5',
          warehouseNameAr: 'عنبر ٥',
          storekeeper: null,
          count: 1,
          oldestHours: 51,
        },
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
  isMock()
    ? Promise.resolve({ rejected: ids.length, failed: [] as BulkFailure[] })
    : call<{ rejected: number; failed: BulkFailure[] }>('/submissions/bulk-reject', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids, reason }),
  })

export const fetchKpis = (from: string, to: string) =>
  isMock()
    ? Promise.resolve({ from, to, turnover: 0.43, avgAgeDays: 41.2, expiredValueCartons: 0, dispatchPerDay: 3.1 } as Kpis)
    : call<Kpis>(`/dashboards/kpis?from=${from}&to=${to}`)

export const fetchPermitGaps = (warehouseId: string, year: number) =>
  isMock()
    ? Promise.resolve({ warehouseId, year, sequenceStart: 1043, sequenceEnd: 1050, used: 6, missing: [1047, 1049] })
    : call<PermitGaps>(`/reports/permit-gaps?warehouseId=${warehouseId}&year=${year}`)

const MOCK_AUDIT: AuditRow[] = [
  {
    id: 'mock-audit-1',
    occurredAt: '2026-12-08T07:12:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'submission.approved',
    entity: 'movement',
    entityId: '9f2c1b40-7a11-4d3e-9a55-1c0d84b7f210',
  },
  {
    id: 'mock-audit-2',
    occurredAt: '2026-12-08T06:40:00Z',
    actorName: 'أمين المخزن (تجريبي)',
    roleAtTime: 'storekeeper',
    action: 'submission.created',
    entity: 'movement',
    entityId: '3b71e0c9-5d42-4a86-b3f7-0e6d2c9a4f18',
  },
  {
    id: 'mock-audit-3',
    occurredAt: '2026-12-07T13:05:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'user.password_reset',
    entity: 'user',
    entityId: 'c4a8d2f6-1e93-4b07-8f52-6a1d9e3c5b74',
  },
  {
    id: 'mock-audit-4',
    occurredAt: '2026-12-07T09:31:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'import.negative_batch_resolved',
    entity: 'import_run',
    entityId: '7d0e5a13-8c64-42f9-a1b8-5f3c2e9d60ab',
  },
]

export const fetchAudit = (params: { from?: string; to?: string; limit?: number; page?: number }) => {
  if (isMock()) {
    const limit = params.limit ?? 50
    const rows = MOCK_AUDIT.slice(0, limit)
    return Promise.resolve({ data: rows, page: { total: MOCK_AUDIT.length } })
  }
  const search = new URLSearchParams()
  if (params.from) search.set('from', params.from)
  if (params.to) search.set('to', params.to)
  search.set('limit', String(params.limit ?? 50))
  search.set('page', String(params.page ?? 1))
  return call<{ data: AuditRow[]; page: { total: number } }>(`/audit?${search.toString()}`)
}

/** Several permits approved at once; each one is decided as a whole document. */
export const bulkApprovePermits = (ids: string[], note?: string) =>
  isMock()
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
  isMock()
    ? Promise.resolve({ rejected: ids.length, failed: [] as BulkFailure[] })
    : call<{ decided: number; failed: BulkFailure[] }>('/permits/bulk-reject', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids, reason }),
      }).then((body) => ({ rejected: body.decided, failed: body.failed }))

export interface SummaryRow {
  warehouseCode: string
  /** The item's id: the stock table opens the item's page from it. */
  itemId: string
  itemCode: string
  /** The item's Arabic name: the stock table shows the code and the name. */
  itemNameAr: string
  /** The row is one batch, so the screen can say which batch and when it expires. */
  batchId: string
  productionDate: string
  expiryDate: string
  band: string
  cartons: number
  batches: number
}

export const fetchSummary = () =>
  isMock()
    ? Promise.resolve([
        // One row per batch: two EX-001 batches in one chamber, each with its own
        // production date, expiry and status, so the screen shows what differs.
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-001',
          itemCode: 'EX-001',
          itemNameAr: 'دجاج مجمد',
          batchId: '7c1a9e04-2b51-4f6d-9a11-0000000000a1',
          productionDate: '2026-11-20',
          expiryDate: '2027-02-10',
          band: 'yellow',
          cartons: 30,
          batches: 1,
        },
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-001',
          itemCode: 'EX-001',
          itemNameAr: 'دجاج مجمد',
          batchId: 'd2f45b18-7e30-4c02-8f77-0000000000a2',
          productionDate: '2026-09-05',
          expiryDate: '2026-12-20',
          band: 'orange',
          cartons: 8,
          batches: 1,
        },
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-003',
          itemCode: 'EX-003',
          itemNameAr: 'لحم بقري مفروم',
          batchId: '31be70c6-91aa-4d55-9c23-0000000000a3',
          productionDate: '2026-10-01',
          expiryDate: '2026-12-28',
          band: 'orange',
          cartons: 0.9,
          batches: 1,
        },
        {
          warehouseCode: 'CH-5',
          itemId: 'it-ex-020',
          itemCode: 'EX-020',
          itemNameAr: 'فراخ كاملة',
          batchId: 'a45c09d1-3f7e-4b18-bd6a-0000000000a4',
          productionDate: '2026-12-01',
          expiryDate: '2027-06-01',
          band: 'green',
          cartons: 5000,
          batches: 1,
        },
      ] as SummaryRow[])
    : // The endpoint answers { data: [...] }. Reading it as a bare array made
      // every card and the stock table read zero with real stock in the
      // database: the response was an object, so the screen kept an empty list.
      call<{ data?: SummaryRow[] }>('/inventory/summary').then((body) => body.data ?? [])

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

export interface ExpiryRow {
  batchId: string
  warehouseId: string
  /** The chamber and the item, so a row says what it is without a second call. */
  chamberCode: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qty: number
  daysRemaining: number
  /** `expired` is its own state, not the red end of near-expiry. */
  band: string
}

export interface Reconciliation {
  date: string
  rows: {
    batchId: string
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }[]
  totals: {
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }
}

export const fetchExpiry = (asOf: string) =>
  isMock()
    ? Promise.resolve([
        { batchId: 'b1', warehouseId: 'w1', chamberCode: 'CH-3', itemId: 'i1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-03-14', qty: 240, daysRemaining: 96, band: 'green' },
        { batchId: 'b2', warehouseId: 'w1', chamberCode: 'CH-5', itemId: 'i1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-09-12', expiryDate: '2026-12-20', qty: 12, daysRemaining: 12, band: 'orange' },
      ] as ExpiryRow[])
    : call<{ data: ExpiryRow[] }>(`/reports/expiry?asOf=${asOf}`).then((body) => body.data)

export const fetchReconciliation = (date: string) =>
  isMock()
    ? Promise.resolve({
        date,
        rows: [
          { batchId: 'b1', opening: 100, inflow: 0, returned: 0, outflow: 30, adjustmentIn: 4, adjustmentOut: 2, reversal: 0, closing: 72 },
        ],
        totals: { opening: 100, inflow: 0, returned: 0, outflow: 30, adjustmentIn: 4, adjustmentOut: 2, reversal: 0, closing: 72 },
      } as Reconciliation)
    : call<Reconciliation>(`/reports/reconciliation?date=${date}`)

// ---------------------------------------------------------------------------
// Accounts (plan section 7.5). The API has had these endpoints since phase 1;
// until now the only way to create an account was the script.
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string
  username: string
  fullName: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  lockedUntil: string | null
  warehouses: Array<{ id: string; code: string; nameAr: string }>
}

export interface UserActivity {
  movements: number
  approvals: number
  lastSeenAt: string | null
  lastLoginAt: string | null
}

export interface Chamber {
  id: string
  code: string
  nameAr: string
}

const MOCK_USERS: UserRow[] = [
  {
    id: 'u-1',
    username: 'sara.demo',
    fullName: 'سارة ع. (تجريبي)',
    role: 'admin',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [],
  },
  {
    id: 'u-2',
    username: 'store1',
    fullName: 'محمد س. (تجريبي)',
    role: 'storekeeper',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [
      { id: 'w-3', code: 'CH-3', nameAr: 'عنبر 3' },
      { id: 'w-5', code: 'CH-5', nameAr: 'عنبر 5' },
    ],
  },
  {
    id: 'u-3',
    username: 'store2',
    fullName: 'هدى ف. (تجريبي)',
    role: 'storekeeper',
    isActive: false,
    mustChangePassword: true,
    lockedUntil: null,
    warehouses: [{ id: 'w-7', code: 'CH-7', nameAr: 'عنبر 7' }],
  },
  {
    id: 'u-4',
    username: 'viewer.demo',
    fullName: 'كريم ن. (تجريبي)',
    role: 'viewer',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [],
  },
]

/**
 * One page of the users list, with the count his filters match.
 *
 * The list used to ask for 100 in one go, so the hundred-and-first account
 * would have vanished with nothing on screen saying so. The screen pages at 30.
 */
export const fetchUsers = (
  params: {
    role?: Role
    active?: boolean
    search?: string
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<{ data: UserRow[]; page: { total: number } }> => {
  if (isMock()) {
    const matching = MOCK_USERS.filter(
      (row) =>
        (params.role === undefined || row.role === params.role) &&
        (params.active === undefined || row.isActive === params.active) &&
        (params.search === undefined ||
          row.fullName.includes(params.search) ||
          row.username.includes(params.search.toLowerCase())),
    )
    const limit = params.limit ?? 30
    const page = params.page ?? 1
    return Promise.resolve({
      data: matching.slice((page - 1) * limit, page * limit),
      page: { total: matching.length },
    })
  }
  const search = new URLSearchParams({
    limit: String(params.limit ?? 30),
    page: String(params.page ?? 1),
  })
  if (params.role) search.set('role', params.role)
  if (params.active !== undefined) search.set('active', String(params.active))
  if (params.search) search.set('search', params.search)
  return call<{ data: UserRow[]; page?: { total?: number } }>(`/users?${search.toString()}`).then(
    (body) => ({ data: body.data, page: { total: body.page?.total ?? 0 } }),
  )
}

export const createUser = (input: {
  username: string
  fullName: string
  role: Role
  warehouseIds: string[]
}) =>
  call<{ user: UserRow; temporaryPassword?: string }>('/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })

export const updateUser = (
  id: string,
  input: { fullName?: string; role?: Role; isActive?: boolean; warehouseIds?: string[] },
) =>
  call<UserRow>(`/users/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })

export const resetUserPassword = (id: string, temporaryPassword?: string) =>
  call<{ temporaryPassword: string }>(`/users/${id}/reset-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(temporaryPassword === undefined ? {} : { temporaryPassword }),
  })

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
  isMock()
    ? Promise.resolve({ data: [] as CountListRow[], page: { page: 1, limit: 30, total: 0, hasMore: false } })
    : call<{ data: CountListRow[]; page: { page: number; limit: number; total: number; hasMore: boolean } }>(
        `/counts?page=${page}${status === undefined ? '' : `&status=${status}`}`,
      )

export const fetchCount = (id: string) =>
  isMock()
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

export const deactivateUser = (id: string, reason: string) =>
  call<UserRow>(`/users/${id}/deactivate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason }),
  })

export const reactivateUser = (id: string) =>
  call<UserRow>(`/users/${id}/reactivate`, { method: 'POST' })

export const fetchUserActivity = (id: string) =>
  isMock()
    ? Promise.resolve({
        movements: 41,
        approvals: 3,
        lastSeenAt: new Date(Date.now() - 600_000).toISOString(),
        lastLoginAt: new Date(Date.now() - 3_600_000).toISOString(),
      })
    : call<UserActivity>(`/users/${id}/activity`)

export const fetchChambers = () =>
  isMock()
    ? Promise.resolve([
        { id: 'w-3', code: 'CH-3', nameAr: 'عنبر 3' },
        { id: 'w-5', code: 'CH-5', nameAr: 'عنبر 5' },
        { id: 'w-7', code: 'CH-7', nameAr: 'عنبر 7' },
      ])
    : call<Array<Record<string, unknown>>>('/warehouses').then((rows) =>
        (Array.isArray(rows) ? rows : ((rows as { data?: Array<Record<string, unknown>> }).data ?? [])).map(
          (row) => ({
            id: String(row.id ?? ''),
            code: String(row.code ?? ''),
            nameAr: String(row.nameAr ?? row.name_ar ?? row.code ?? ''),
          }),
        ),
      )

// ---------------------------------------------------------------------------
// Settings (plan section 7.21): the catalogue, with its type and its bounds.
// ---------------------------------------------------------------------------

export interface SettingRow {
  key: string
  value: string | number | boolean
  /** The catalogue's own names: every numeric setting is `integer`, not `number`. */
  type: 'string' | 'integer' | 'number' | 'boolean' | 'enum'
  min: number | null
  max: number | null
  values: string[] | null
  locked: boolean
  description: string
  updatedAt: string | null
  updatedByName: string | null
}

const MOCK_SETTINGS: SettingRow[] = [
  {
    key: 'company.name',
    value: 'ثلاجة الإسلامية 1',
    type: 'string',
    min: null,
    max: null,
    values: null,
    locked: false,
    description: 'الاسم كما يظهر في الترويسة والإذن المطبوع',
    updatedAt: null,
    updatedByName: null,
  },
  {
    key: 'approval.carton_threshold',
    value: 25,
    type: 'number',
    min: 1,
    max: 500,
    values: null,
    locked: false,
    description: 'الكمية بالكراتين التي فوقها يحتاج الصرف موافقة',
    updatedAt: null,
    updatedByName: null,
  },
]

export const fetchSettings = () =>
  isMock()
    ? Promise.resolve(MOCK_SETTINGS)
    : call<{ data: SettingRow[] }>('/settings').then((body) => body.data)

export const updateSetting = (key: string, value: unknown) =>
  call<SettingRow>('/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, value }),
  })

/* ------------------------------------------------------------------ *
 * Chambers: the list, what one chamber holds now, and its history.
 * ------------------------------------------------------------------ */

export interface ChamberRow {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  supervisorName: string | null
  isActive: boolean
  sortOrder: number
}

export interface ChamberItem {
  itemId: string
  itemCode: string
  itemNameAr: string
  cartons: string
  batches: number
  nearestExpiry: string | null
  bands: Record<string, string>
}

export interface ChamberTotals {
  cartons: string
  items: number
  batches: number
  bands: Record<string, string>
}

export interface ChamberContents {
  warehouse: ChamberRow
  totals: ChamberTotals
  items: ChamberItem[]
}

export interface ChamberMovement {
  id: string
  movementNo: string | null
  movementDate: string
  type: string
  qty: string
  qtyDelta: string
  itemCode: string
  itemNameAr: string
  storekeeperName: string | null
  permitNo: string | null
  permitYear: number | null
}

const MOCK_CHAMBER_ROWS: ChamberRow[] = [
  { id: 'w-3', code: 'CH-3', nameAr: 'عنبر ٣', nameEn: 'Chamber 3', supervisorName: null, isActive: true, sortOrder: 1 },
  { id: 'w-5', code: 'CH-5', nameAr: 'عنبر ٥', nameEn: 'Chamber 5', supervisorName: null, isActive: true, sortOrder: 2 },
  { id: 'w-9', code: 'CH-9', nameAr: 'عنبر ٩', nameEn: 'Chamber 9', supervisorName: null, isActive: true, sortOrder: 3 },
  { id: 'w-1', code: 'CH-1', nameAr: 'عنبر ١', nameEn: 'Chamber 1', supervisorName: null, isActive: false, sortOrder: 4 },
]

const MOCK_CHAMBER_CONTENTS: Record<string, ChamberContents> = {
  'w-3': {
    warehouse: MOCK_CHAMBER_ROWS[0]!,
    totals: { cartons: '240.000', items: 2, batches: 3, bands: { ok: '210.000', orange: '30.000' } },
    items: [
      {
        itemId: 'it-1',
        itemCode: 'CHK-01',
        itemNameAr: 'دجاج مجمد',
        cartons: '210.000',
        batches: 2,
        nearestExpiry: '2026-12-20',
        bands: { ok: '180.000', orange: '30.000' },
      },
      {
        itemId: 'it-2',
        itemCode: 'BEEF-02',
        itemNameAr: 'لحم بقري',
        cartons: '30.000',
        batches: 1,
        nearestExpiry: '2026-12-20',
        bands: { ok: '30.000' },
      },
    ],
  },
  'w-5': {
    warehouse: MOCK_CHAMBER_ROWS[1]!,
    totals: { cartons: '90.000', items: 1, batches: 1, bands: { ok: '90.000' } },
    items: [
      {
        itemId: 'it-2',
        itemCode: 'BEEF-02',
        itemNameAr: 'لحم بقري',
        cartons: '90.000',
        batches: 1,
        nearestExpiry: '2027-01-20',
        bands: { ok: '90.000' },
      },
    ],
  },
  'w-9': {
    warehouse: MOCK_CHAMBER_ROWS[2]!,
    totals: { cartons: '0.000', items: 0, batches: 0, bands: {} },
    items: [],
  },
  'w-1': {
    warehouse: MOCK_CHAMBER_ROWS[3]!,
    totals: { cartons: '252.000', items: 1, batches: 2, bands: { ok: '252.000' } },
    items: [
      {
        itemId: 'it-1',
        itemCode: 'CHK-01',
        itemNameAr: 'دجاج مجمد',
        cartons: '252.000',
        batches: 2,
        nearestExpiry: '2027-01-05',
        bands: { ok: '252.000' },
      },
    ],
  },
}

const MOCK_CHAMBER_MOVEMENTS: Record<string, ChamberMovement[]> = {
  'w-3': [
    {
      id: 'm-3',
      movementNo: 'M-1043',
      movementDate: '2026-12-07',
      type: 'outflow',
      qty: '30.000',
      qtyDelta: '-30.000',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      storekeeperName: 'مستلم ٢ (تجريبي)',
      permitNo: '1043',
      permitYear: 2026,
    },
    {
      id: 'm-2',
      movementNo: 'M-1041',
      movementDate: '2026-12-05',
      type: 'inflow',
      qty: '120.000',
      qtyDelta: '120.000',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      storekeeperName: 'أمين المخزن (تجريبي)',
      permitNo: null,
      permitYear: null,
    },
  ],
}

export const fetchChamberRows = () =>
  isMock()
    ? Promise.resolve(
        MOCK_CHAMBER_ROWS.map((row) => ({
          ...row,
          totals: MOCK_CHAMBER_CONTENTS[row.id]?.totals ?? { cartons: '0.000', items: 0, batches: 0, bands: {} },
        })),
      )
    : call<{ data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>('/warehouses').then(
        (rows) => {
          const list = Array.isArray(rows) ? rows : (rows.data ?? [])
          return list.map((row) => ({
            id: String(row.id ?? ''),
            code: String(row.code ?? ''),
            nameAr: String(row.nameAr ?? ''),
            nameEn: (row.nameEn as string | null) ?? null,
            supervisorName: (row.supervisorName as string | null) ?? null,
            isActive: Boolean(row.isActive ?? true),
            sortOrder: Number(row.sortOrder ?? 0),
            // The server already sends each chamber's cartons, item count and
            // batch count. Dropping them here is why the list read "—" and "0
            // فيها مخزون" while the same chamber's detail pane showed thousands.
            totals: row.totals as
              | { cartons: string; items: number; batches: number; bands: Record<string, string> }
              | undefined,
          }))
        },
      )

export const fetchChamberContents = (id: string) =>
  isMock()
    ? Promise.resolve(MOCK_CHAMBER_CONTENTS[id] ?? MOCK_CHAMBER_CONTENTS['w-9']!)
    : call<ChamberContents>(`/warehouses/${id}/contents`)

export const fetchChamberMovements = (id: string, limit = 8) =>
  isMock()
    ? Promise.resolve(MOCK_CHAMBER_MOVEMENTS[id] ?? [])
    : call<{ data: ChamberMovement[] }>(`/warehouses/${id}/movements?limit=${limit}`).then((body) => body.data)

export const createChamber = (body: { code: string; nameAr: string; nameEn?: string; sortOrder?: number }) =>
  isMock()
    ? Promise.resolve({ id: `w-${Date.now()}`, code: body.code, nameAr: body.nameAr, nameEn: body.nameEn ?? null, supervisorName: null, isActive: true, sortOrder: body.sortOrder ?? 0 })
    : call<ChamberRow>('/warehouses', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const updateChamber = (id: string, patch: { nameAr?: string; nameEn?: string; isActive?: boolean; sortOrder?: number }) =>
  isMock()
    ? Promise.resolve(MOCK_CHAMBER_ROWS.find((row) => row.id === id) ?? MOCK_CHAMBER_ROWS[0]!)
    : call<ChamberRow>(`/warehouses/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })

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

const MOCK_ITEMS: ItemOption[] = [
  { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', categoryNameAr: 'دواجن' },
  { id: 'it-2', code: 'BEEF-02', nameAr: 'لحم بقري', categoryNameAr: 'لحوم' },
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
  if (isMock()) {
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
  if (isMock()) {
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
  if (!isMock()) return call<DispatchDailyRange>(`/reports/dispatch-daily?from=${from}&to=${to}`)
  const dates = [...new Set(MOCK_DECEMBER_MOVEMENTS.map((movement) => movement.date))]
    .filter((date) => date >= from && date <= to)
    .sort()
  return Promise.resolve({ from, to, days: dates.map(mockSheet) })
}

export const fetchDispatchDaily = (date: string) =>
  isMock() ? Promise.resolve(mockSheet(date)) : call<DispatchDailyReport>(`/reports/dispatch-daily?date=${date}`)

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

const MOCK_ITEM_MOVEMENTS: Record<string, ItemMovementRow[]> = {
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
      movementDate: `2026-11-${String(index + 1).padStart(2, '0')}`,
      qty: String(10 + index),
      permitNo: index % 3 === 0 ? null : String(1040 + index),
      reason: null,
    })),
  ].sort((a, b) => b.movementDate.localeCompare(a.movementDate)),
}

/** This item's own ledger rows, in and out, newest first. */
export const fetchItemMovements = (itemId: string, limit = 20) =>
  isMock()
    ? Promise.resolve((MOCK_ITEM_MOVEMENTS[itemId] ?? []).slice(0, limit))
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

export const fetchItemOptions = () =>
  isMock()
    ? Promise.resolve(MOCK_ITEMS)
    : call<{ data?: Array<Record<string, unknown>> }>('/items?limit=200').then((body) =>
        (body.data ?? []).map((row) => ({
          id: String(row.id ?? ''),
          code: String(row.code ?? ''),
          nameAr: String(row.nameAr ?? ''),
          categoryNameAr: String(row.categoryNameAr ?? ''),
        })),
      )

export const postReturn = (body: { batchId: string; qty: number; movementDate: string; note?: string }) =>
  isMock()
    ? Promise.resolve({})
    : call<unknown>('/movements/return', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const postAdjustment = (body: { batchId: string; qtyDelta: number; reason: string; movementDate: string }) =>
  isMock()
    ? Promise.resolve({})
    : call<unknown>('/movements/adjustment', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const reverseMovement = (id: string, reason: string) =>
  isMock()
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
  isMock()
    ? Promise.resolve({})
    : call<unknown>('/opening-inventory', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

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
  isMock()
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
    : call<{ data?: Array<Record<string, unknown>> }>(
        `/batches?hasStock=true&itemId=${itemId}&warehouseId=${warehouseId}`,
      ).then((body) =>
        (body.data ?? []).map((row) => ({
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
          // The server ranks every batch it returns. This mapping used to build
          // its own object and drop the rank, so the dispatch picker showed a
          // batch with 26 days left as طازج while the batches screen showed the
          // same batch as قريب الانتهاء.
          band: (row.band as BatchBand | undefined) ?? 'ok',
        })),
      )

export type BackupRow = {
  id: string
  kind: 'manual' | 'nightly'
  status: 'running' | 'done' | 'failed'
  startedAt: string
  finishedAt: string | null
  byteSize: number | null
  sha256: string | null
  fileName: string | null
  error: string | null
  /** The failure's code; the screen says this, not the English sentence beside it. */
  errorCode: string | null
  createdBy: string | null
  createdByName: string | null
}

/** The register of database copies, newest first. */
export async function fetchBackups(): Promise<BackupRow[]> {
  if (isMock()) return []
  const body = await call<{ data?: BackupRow[] }>('/backups')
  return body.data ?? []
}

/** Takes a copy now. The server writes it and answers with the finished row. */
export async function createBackup(): Promise<BackupRow> {
  if (isMock()) throw new Error('BACKUP_NEEDS_SERVER')
  return await call<BackupRow>('/backups', { method: 'POST' })
}

/** A restore drill: what was compared and whether it matched. */
export type BackupCheck = {
  id: string
  status: 'running' | 'passed' | 'failed'
  startedAt: string
  finishedAt: string | null
  tablesCompared: number | null
  rowsCompared: number | null
  mismatchedTables: string[]
  detail: string | null
}

/** The state of the copies: age, the second location, and the last drill. */
export type BackupStatus = {
  state: 'ok' | 'stale' | 'missing' | 'failing'
  ageHours: number | null
  lastDoneAt: string | null
  /** The machine's English sentence is kept for the log; `code` is what the
   *  screen says. */
  lastError: { at: string; code: string | null; message: string } | null
  copy: {
    state: 'ok' | 'stale' | 'missing' | 'failed' | 'not_configured'
    ageHours: number | null
    sameDevice: boolean | null
    path: string | null
  }
  check: BackupCheck | null
  diskFreeBytes: number | null
  warnings: string[]
  checks: BackupCheck[]
}

/** How the copies are doing, for the screen that shows them. */
/**
 * Proves the newest copy restores. The server loads it into a scratch database of
 * its own, compares every table, and drops the scratch database; the live
 * database is never opened for writing. A failed drill answers 422 with the same
 * shape, so the screen can say why.
 */
export interface BackupCheckOutcome {
  passed: boolean
  scratchDropped: boolean
  dropError: string | null
  check: {
    detail: string | null
    status: string
    tablesCompared?: number | null
    rowsCompared?: number | null
    mismatchedTables?: string[]
  }
  /**
   * Why the drill could not run, as a code this app has words for, or null when
   * the drill ran and the detail is a comparison rather than an error.
   */
  code: string | null
}

export async function runBackupCheck(backupId?: string): Promise<BackupCheckOutcome> {
  if (isMock())
    return { passed: true, scratchDropped: true, dropError: null, check: { detail: null, status: 'passed' }, code: null }
  return await call<BackupCheckOutcome>('/backups/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(backupId === undefined ? {} : { backupId }),
  })
}

export async function fetchBackupStatus(): Promise<BackupStatus | null> {
  if (isMock()) return null
  return await call<BackupStatus>('/backups/status')
}

/** Downloads a copy. The bytes are the dump itself, gzipped. */
export async function downloadBackup(id: string, fileName: string): Promise<void> {
  await downloadExport(`/backups/${id}/download`, fileName)
}

/**
 * A report export. The server builds the workbook and names the file; this only
 * carries the bytes to the tab, so a failed export says so instead of leaving a
 * blank download.
 */
export async function downloadExport(path: string, fallbackName: string): Promise<void> {
  if (isMock()) throw new Error('EXPORT_NEEDS_SERVER')
  const response = await fetch(`${API}${path}`, { credentials: 'include', headers: authHeaders() })
  if (!response.ok) {
    if (response.status === 403) throw new Forbidden('forbidden')
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code)
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  const named = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = named?.[1] ?? fallbackName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * The printable permit. The server renders it, stores it and records the job;
 * this only carries the bytes to the tab, so a permit that fails to render says
 * so instead of opening a blank page.
 */
export async function fetchPermitPdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetch(`${API}/movements/${movementId}/permit.pdf${langQuery(lang)}`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    // The permit job names what went wrong (no browser, or the print failed);
    // carry that code so the screen can say it in Arabic.
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code, body.error.details ?? {})
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}


/**
 * A report as the server's own A4 document: the same header, logo, margins and
 * page numbering as the permit and the received note.
 *
 * The reports screen used to call window.print() on itself, so the sheet was a
 * screenshot of the app: the shell's column, the on-screen cards, the controls.
 * These three carry the document template instead (owner, 2026-12-14).
 */
async function fetchReportPdf(path: string, lang: PrintLang): Promise<Blob> {
  if (isMock()) throw new Error('REPORT_NEEDS_SERVER')
  const response = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}${lang === 'en' ? 'lang=en' : 'lang=ar'}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code)
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}

/** الحركة اليومية: one day's movement per chamber, as the printed document. */
export function fetchDailyReportPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/daily-report.pdf?date=${encodeURIComponent(date)}`, lang)
}

/** المخزون الآن: the stock as at a day, as the printed document. */
export function fetchStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/** المطابقة: one day's reconciliation on its own sheet. */
export function fetchReconciliationPdf(date: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/reconciliation.pdf?date=${encodeURIComponent(date)}`, lang)
}

/** الأعمار: the waiting permits by chamber, on their own sheet. */
export function fetchAgingPdf(olderThanHours = 24, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/aging.pdf?olderThanHours=${olderThanHours}`, lang)
}

/** الملخص: the stock report's summary section on its own sheet. */
export function fetchStockSummaryPdf(from: string, to: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/stock-summary.pdf?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, lang)
}

/** الحركات اليدوية: one page of the ledger with its filters, as the printed document. */
export function fetchLedgerPdf(
  filters: { itemId?: string; expiryDate?: string; types?: string[]; page?: number; limit?: number },
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({
    page: String(filters.page ?? 1),
    limit: String(filters.limit ?? 30),
  })
  if (filters.itemId !== undefined) params.set('itemId', filters.itemId)
  if (filters.expiryDate !== undefined) params.set('expiryDate', filters.expiryDate)
  if (filters.types !== undefined && filters.types.length > 0) params.set('types', filters.types.join(','))
  return fetchReportPdf(`/documents/ledger.pdf?${params.toString()}`, lang)
}

/** الأصناف الراكدة: the batches nothing has left, as of a day, as the printed document. */
export function fetchSlowStockReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/slow-stock-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/** تقرير أمين المخزن: one storekeeper's work over a period, as the printed document. */
export function fetchStorekeeperReportPdf(
  userId: string,
  from: string,
  to: string,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ userId, from, to })
  return fetchReportPdf(`/documents/storekeeper-report.pdf?${params.toString()}`, lang)
}

/** تقرير الحركات: the movement over a period, grouped the way the screen grouped it. */
export function fetchMovementsReportPdf(
  from: string,
  to: string,
  groupBy: MovementGroupBy,
  lang: PrintLang = 'ar',
): Promise<Blob> {
  const params = new URLSearchParams({ from, to, groupBy })
  return fetchReportPdf(`/documents/movements-report.pdf?${params.toString()}`, lang)
}

/** ورقة الجرد: the blind count sheet for one chamber, as the printed document. */
export function fetchCountSheetPdf(warehouseId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/count-sheet.pdf?warehouseId=${encodeURIComponent(warehouseId)}`, lang)
}

/** الصلاحية: the batches that have expired or are about to, as a document. */
export function fetchExpiryReportPdf(asOf: string, lang: PrintLang = 'ar'): Promise<Blob> {
  return fetchReportPdf(`/documents/expiry-report.pdf?asOf=${encodeURIComponent(asOf)}`, lang)
}

/**
 * The goods received note: the delivery note's other half.
 *
 * Stock coming in used to leave no paper at all, so the chamber's increase rested
 * on the app alone. This is the sheet the deliverer signs. It is generated and
 * stored like the delivery note, so the same movement printed twice is the same
 * bytes.
 */
export async function fetchReceiptNotePdf(movementId: string, lang: PrintLang = 'ar'): Promise<Blob> {
  if (isMock()) throw new Error('PERMIT_NEEDS_SERVER')
  const response = await fetch(`${API}/documents/receipt-note.pdf?movementId=${encodeURIComponent(movementId)}${lang === 'en' ? '&lang=en' : ''}`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 403) throw new Forbidden('forbidden')
  if (!response.ok) {
    const raw = await response.text()
    try {
      const body = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (body.error?.code !== undefined) {
        throw new ApiError(response.status, body.error.code, body.error.message ?? body.error.code)
      }
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
    }
    throw new ApiError(response.status, 'UNKNOWN', raw)
  }
  return await response.blob()
}

/**
 * The company logo, as the bytes to preview. Null means none is set, which is a
 * normal state: the page draws its own mark until the owner uploads one.
 */
export async function fetchCompanyLogo(): Promise<Blob | null> {
  if (isMock()) return null
  const response = await fetch(`${API}/settings/company-logo`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new ApiError(response.status, 'LOGO_FAILED', 'the logo could not be read')
  return await response.blob()
}

/** Uploads the logo; the server points the setting at the stored file. */
export async function uploadCompanyLogo(file: File): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(`${API}/settings/company-logo`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body,
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    let code = 'LOGO_FAILED'
    try {
      const parsed = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (parsed.error?.code !== undefined) {
        code = parsed.error.code
        message = parsed.error.message ?? code
      }
    } catch {
      /* not our error shape: keep the plain body */
    }
    throw new ApiError(response.status, code, message)
  }
}

/**
 * الأصناف: the list an admin curates, and the one place a shelf life changes.
 *
 * A shelf-life change never edits a batch that already exists. The server keeps
 * versions with an effective date and every batch keeps the months it was made
 * with, so this posts a new version instead of writing a field.
 */
export interface ItemRecord {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  unit: string
  isActive: boolean
  categoryId: string
  categoryNameAr: string
  shelfLifeMonths: number | null
  shelfLifeEffectiveFrom: string | null
  /** Cartons. Null means the bell does not watch this item. */
  minQty?: number | null
}

export interface CategoryRecord {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
}

export interface ShelfLifeVersion {
  id: string
  months: number
  effectiveFrom: string
  reason: string
  createdByName: string
  createdAt: string
}

const MOCK_CATEGORIES: CategoryRecord[] = [
  { id: 'cat-1', nameAr: 'دواجن', nameEn: 'Poultry', isActive: true },
  { id: 'cat-2', nameAr: 'لحوم', nameEn: 'Meat', isActive: true },
  { id: 'cat-3', nameAr: 'أسماك', nameEn: 'Fish', isActive: true },
  { id: 'cat-4', nameAr: 'خضروات', nameEn: 'Vegetables', isActive: true },
]

const MOCK_ITEM_ROWS: ItemRecord[] = [
  { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', nameEn: 'Frozen chicken', unit: 'كرتونة', isActive: true, categoryId: 'cat-1', categoryNameAr: 'دواجن', shelfLifeMonths: 12, shelfLifeEffectiveFrom: '2026-01-01' },
  { id: 'it-2', code: 'BEEF-02', nameAr: 'لحم بقري', nameEn: 'Beef', unit: 'كرتونة', isActive: true, categoryId: 'cat-2', categoryNameAr: 'لحوم', shelfLifeMonths: 9, shelfLifeEffectiveFrom: '2026-02-15' },
  { id: 'it-3', code: 'FSH-03', nameAr: 'سمك فيليه', nameEn: 'Fish fillet', unit: 'كرتونة', isActive: true, categoryId: 'cat-3', categoryNameAr: 'أسماك', shelfLifeMonths: 6, shelfLifeEffectiveFrom: '2025-11-01' },
  { id: 'it-4', code: 'POT-04', nameAr: 'بطاطس مجمدة', nameEn: 'Frozen potatoes', unit: 'كرتونة', isActive: true, categoryId: 'cat-4', categoryNameAr: 'خضروات', shelfLifeMonths: 18, shelfLifeEffectiveFrom: '2026-03-01' },
  { id: 'it-5', code: 'ONI-05', nameAr: 'بصل مفروم', nameEn: 'Chopped onion', unit: 'كرتونة', isActive: false, categoryId: 'cat-4', categoryNameAr: 'خضروات', shelfLifeMonths: 12, shelfLifeEffectiveFrom: '2025-09-10' },
  { id: 'it-6', code: 'SHP-06', nameAr: 'لحم ضأن', nameEn: 'Lamb', unit: 'كرتونة', isActive: true, categoryId: 'cat-2', categoryNameAr: 'لحوم', shelfLifeMonths: null, shelfLifeEffectiveFrom: null },
]

const MOCK_SHELF_LIFE: Record<string, ShelfLifeVersion[]> = {
  'it-1': [
    { id: 'sl-3', months: 12, effectiveFrom: '2026-01-01', reason: 'قرار المورد للموسم الجديد', createdByName: 'admin', createdAt: '2026-01-01T08:00:00Z' },
    { id: 'sl-2', months: 9, effectiveFrom: '2025-06-01', reason: 'أول تسجيل للصنف', createdByName: 'admin', createdAt: '2025-06-01T08:00:00Z' },
  ],
  'it-2': [
    { id: 'sl-4', months: 9, effectiveFrom: '2026-02-15', reason: 'تحديث بطاقة الصنف', createdByName: 'admin', createdAt: '2026-02-15T09:30:00Z' },
  ],
}

function toItemRecord(row: Record<string, unknown>): ItemRecord {
  const months = row.shelfLifeMonths
  return {
    id: String(row.id ?? ''),
    code: String(row.code ?? ''),
    nameAr: String(row.nameAr ?? ''),
    nameEn: (row.nameEn as string | null) ?? null,
    unit: String(row.unit ?? 'كرتونة'),
    isActive: Boolean(row.isActive ?? true),
    categoryId: String(row.categoryId ?? ''),
    categoryNameAr: String(row.categoryNameAr ?? ''),
    shelfLifeMonths: months === null || months === undefined ? null : Number(months),
    shelfLifeEffectiveFrom: (row.shelfLifeEffectiveFrom as string | null) ?? null,
    minQty: row.minQty === null || row.minQty === undefined ? null : Number(row.minQty),
  }
}

function toVersion(row: Record<string, unknown>): ShelfLifeVersion {
  return {
    id: String(row.id ?? ''),
    months: Number(row.months ?? 0),
    effectiveFrom: String(row.effectiveFrom ?? ''),
    reason: String(row.reason ?? ''),
    createdByName: String(row.createdByName ?? ''),
    createdAt: String(row.createdAt ?? ''),
  }
}

/** A destination: where the goods went, as one row the admin curates. */
export interface DestinationRecord {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
  /** How many movements already name it, which is why it is retired, not deleted. */
  movementCount: number
}

const MOCK_DESTINATIONS: DestinationRecord[] = [
  { id: 'dst-1', nameAr: 'محمد عبد الرحمن', nameEn: 'Mohamed Abdelrahman', isActive: true, movementCount: 12 },
  { id: 'dst-2', nameAr: 'سوق العبور', nameEn: 'Obour market', isActive: true, movementCount: 7 },
  { id: 'dst-3', nameAr: 'محل قديم', nameEn: null, isActive: false, movementCount: 3 },
]

/**
 * @param active `true` is the list a form offers; nothing is the admin's list,
 *        retired destinations included.
 */
export const fetchDestinations = (active?: boolean): Promise<DestinationRecord[]> =>
  isMock()
    ? Promise.resolve(active === undefined ? MOCK_DESTINATIONS : MOCK_DESTINATIONS.filter((row) => row.isActive === active))
    : call<{ data?: Array<Record<string, unknown>> }>(
        `/destinations${active === undefined ? '' : `?active=${active ? 'true' : 'false'}`}`,
      ).then((body) =>
        (body.data ?? []).map((row) => ({
          id: String(row.id ?? ''),
          nameAr: String(row.nameAr ?? ''),
          nameEn: (row.nameEn as string | null) ?? null,
          isActive: Boolean(row.isActive ?? true),
          movementCount: Number(row.movementCount ?? 0),
        })),
      )

export const fetchCategories = () =>
  isMock()
    ? Promise.resolve(MOCK_CATEGORIES)
    : call<{ data?: Array<Record<string, unknown>> }>('/categories').then((body) =>
        (body.data ?? []).map((row) => ({
          id: String(row.id ?? ''),
          nameAr: String(row.nameAr ?? ''),
          nameEn: (row.nameEn as string | null) ?? null,
          isActive: Boolean(row.isActive ?? true),
        })),
      )

export const fetchItems = (
  query: { search?: string; categoryId?: string; active?: boolean; limit?: number } = {},
) => {
  if (isMock()) {
    const needle = (query.search ?? '').trim().toLowerCase()
    return Promise.resolve(
      MOCK_ITEM_ROWS.filter(
        (row) =>
          (query.active === undefined || row.isActive === query.active) &&
          (query.categoryId === undefined || row.categoryId === query.categoryId) &&
          (needle === '' ||
            row.nameAr.toLowerCase().includes(needle) ||
            row.code.toLowerCase().includes(needle) ||
            (row.nameEn ?? '').toLowerCase().includes(needle)),
      ),
    )
  }
  const params = new URLSearchParams({ limit: String(query.limit ?? 200) })
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.categoryId !== undefined) params.set('categoryId', query.categoryId)
  return call<{ data?: Array<Record<string, unknown>> }>(`/items?${params.toString()}`).then((body) =>
    (body.data ?? []).map(toItemRecord),
  )
}

/**
 * One page of the items list, with the count his filters match.
 *
 * The list used to come back whole with a limit of 200, which is fine until the
 * catalogue grows past it and rows disappear with nothing on screen saying so.
 * The screen pages at 30, the way he asked for the permits list.
 */
export interface ItemPage {
  rows: ItemRecord[]
  total: number
}

export const fetchItemPage = (
  query: {
    search?: string
    categoryId?: string
    active?: boolean
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<ItemPage> => {
  if (isMock()) {
    const needle = (query.search ?? '').trim().toLowerCase()
    const matching = MOCK_ITEM_ROWS.filter(
      (row) =>
        (query.active === undefined || row.isActive === query.active) &&
        (query.categoryId === undefined || row.categoryId === query.categoryId) &&
        (needle === '' ||
          row.nameAr.toLowerCase().includes(needle) ||
          row.code.toLowerCase().includes(needle) ||
          (row.nameEn ?? '').toLowerCase().includes(needle)),
    )
    const limit = query.limit ?? 30
    const page = query.page ?? 1
    return Promise.resolve({
      rows: matching.slice((page - 1) * limit, page * limit),
      total: matching.length,
    })
  }
  const params = new URLSearchParams({
    limit: String(query.limit ?? 30),
    page: String(query.page ?? 1),
  })
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.categoryId !== undefined) params.set('categoryId', query.categoryId)
  if (query.active !== undefined) params.set('active', query.active ? 'true' : 'false')
  return call<{
    data?: Array<Record<string, unknown>>
    page?: { total?: number }
  }>(`/items?${params.toString()}`).then((body) => ({
    rows: (body.data ?? []).map(toItemRecord),
    total: body.page?.total ?? 0,
  }))
}

export const fetchItemDetail = (id: string) =>
  isMock()
    ? Promise.resolve({
        item: MOCK_ITEM_ROWS.find((row) => row.id === id) ?? MOCK_ITEM_ROWS[0]!,
        shelfLife: MOCK_SHELF_LIFE[id] ?? [],
      })
    : call<{ item: Record<string, unknown>; shelfLife?: Array<Record<string, unknown>> }>(`/items/${id}`).then(
        (body) => ({
          item: toItemRecord(body.item),
          shelfLife: (body.shelfLife ?? []).map(toVersion),
        }),
      )

export const createItem = (body: {
  code: string
  nameAr: string
  nameEn?: string
  categoryId: string
  shelfLifeMonths: number
  effectiveFrom?: string
}) => {
  if (isMock()) {
    const category = MOCK_CATEGORIES.find((row) => row.id === body.categoryId) ?? MOCK_CATEGORIES[0]!
    const created: ItemRecord = {
      id: `it-${Date.now()}`,
      code: body.code,
      nameAr: body.nameAr,
      nameEn: body.nameEn ?? null,
      unit: 'كرتونة',
      isActive: true,
      categoryId: category.id,
      categoryNameAr: category.nameAr,
      shelfLifeMonths: body.shelfLifeMonths,
      shelfLifeEffectiveFrom: body.effectiveFrom ?? null,
    }
    MOCK_ITEM_ROWS.unshift(created)
    MOCK_SHELF_LIFE[created.id] = [
      {
        id: `sl-${Date.now()}`,
        months: body.shelfLifeMonths,
        effectiveFrom: body.effectiveFrom ?? '',
        reason: 'أول تسجيل للصنف',
        createdByName: 'admin',
        createdAt: new Date().toISOString(),
      },
    ]
    return Promise.resolve({ item: created, shelfLife: MOCK_SHELF_LIFE[created.id]! })
  }
  return call<{ item: Record<string, unknown>; shelfLife?: Array<Record<string, unknown>> }>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => ({ item: toItemRecord(result.item), shelfLife: (result.shelfLife ?? []).map(toVersion) }))
}

export const updateItem = (
  id: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    categoryId?: string
    isActive?: boolean
    minQty?: number | null
  },
) => {
  if (isMock()) {
    const row = MOCK_ITEM_ROWS.find((entry) => entry.id === id)
    if (row !== undefined) {
      if (patch.nameAr !== undefined) row.nameAr = patch.nameAr
      if (patch.nameEn !== undefined) row.nameEn = patch.nameEn
      if (patch.isActive !== undefined) row.isActive = patch.isActive
      if (patch.minQty !== undefined) row.minQty = patch.minQty
      if (patch.categoryId !== undefined) {
        row.categoryId = patch.categoryId
        row.categoryNameAr = MOCK_CATEGORIES.find((c) => c.id === patch.categoryId)?.nameAr ?? row.categoryNameAr
      }
    }
    return Promise.resolve(row ?? MOCK_ITEM_ROWS[0]!)
  }
  return call<Record<string, unknown>>(`/items/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  }).then(toItemRecord)
}

export const addShelfLife = (id: string, body: { months: number; effectiveFrom: string; reason: string }) => {
  if (isMock()) {
    const row = MOCK_ITEM_ROWS.find((entry) => entry.id === id)
    if (row !== undefined) {
      row.shelfLifeMonths = body.months
      row.shelfLifeEffectiveFrom = body.effectiveFrom
    }
    const versions = [
      {
        id: `sl-${Date.now()}`,
        months: body.months,
        effectiveFrom: body.effectiveFrom,
        reason: body.reason,
        createdByName: 'admin',
        createdAt: new Date().toISOString(),
      },
      ...(MOCK_SHELF_LIFE[id] ?? []),
    ]
    MOCK_SHELF_LIFE[id] = versions
    return Promise.resolve(versions)
  }
  return call<{ data?: Array<Record<string, unknown>> }>(`/items/${id}/shelf-life`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => (result.data ?? []).map(toVersion))
}

/**
 * The audit chain check. The server recomputes every row hash and its link to
 * the row before it; a null firstBrokenId means nothing moved under us.
 */
export interface AuditVerify {
  checked: number
  firstBrokenId: number | null
}

export const fetchAuditVerify = (filters: { from?: string; to?: string } = {}) => {
  // The mock log is four rows long, so the mock walk answers for four: a count
  // that disagrees with the list beside it reads as a broken chain to anyone
  // comparing the two numbers.
  if (isMock()) return Promise.resolve({ checked: MOCK_AUDIT.length, firstBrokenId: null })
  const params = new URLSearchParams()
  if (filters.from !== undefined) params.set('from', filters.from)
  if (filters.to !== undefined) params.set('to', filters.to)
  const query = params.toString()
  return call<AuditVerify>(`/audit/verify${query === '' ? '' : `?${query}`}`)
}

/**
 * الأذون: the permit as a document, a header and the lines under it.
 *
 * The header does not invent one value for a document that has several: it
 * reports the range of its lines' dates, says "both" when they move in two
 * directions, and names the storekeeper most of the lines came from with the
 * others beside it. The lines stay the truth.
 */
export type PermitDirection = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'
export type PermitStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'conflict'

export interface PermitRecord {
  id: string
  permitNo: string
  /** The pass number written beside the permit number, when the paper has one. */
  permitPassNo?: string | null
  /** Which number a search matched, when this row came back from a search. */
  matchedOn?: 'permit' | 'pass' | null
  permitYear: number
  permitDate: string | null
  direction: PermitDirection | null
  status: PermitStatus
  receiverName: string | null
  destinationName: string | null
  storekeeperName: string | null
  notes: string | null
  /** Why it was rejected, who decided and when. Kept on the permit. */
  decisionReason?: string | null
  decidedAt?: string | null
  decidedByName?: string | null
  /** The destination row the header names, so an edit starts from what it has. */
  destinationId?: string | null
  /**
   * How much of an approved permit was undone afterwards. A permit has no status
   * of its own for that: the ledger holds it, so the server reads it from there.
   */
  reversedLines?: number
  reversedAt?: string | null
  reversedBy?: string | null
  reversalReason?: string | null
  version: number
  lineCount: number
  qtyTotal: string
  firstLineDate: string | null
  lastLineDate: string | null
  directions: string[]
  storekeepers: string[]
}

export interface PermitLine {
  id: string
  position: number
  batchId: string
  qty: string
  lineDate: string | null
  direction: PermitDirection | null
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string | null
  expiryDate: string | null
  conflictCode: string | null
  movementId: string | null
  storekeeperName?: string | null
}

const MOCK_PERMITS: PermitRecord[] = [
  {
    id: 'pm-q1', permitNo: '88421', permitYear: 2026, permitDate: '2026-12-08', direction: 'outflow',
    status: 'pending', receiverName: 'عميل تجريبي', destinationName: null, storekeeperName: 'storekeeper',
    notes: null, version: 2, lineCount: 2, qtyTotal: '40.000', firstLineDate: '2026-12-08',
    lastLineDate: '2026-12-08', directions: ['outflow'], storekeepers: [],
  },
  {
    id: 'pm-1', permitNo: '1043', permitPassNo: '55117', permitYear: 2026, permitDate: '2026-12-01', direction: 'outflow',
    status: 'draft', receiverName: 'مستلم تجريبي', destinationName: null, storekeeperName: 'admin',
    notes: null, version: 3, lineCount: 3, qtyTotal: '72.500', firstLineDate: '2026-12-01',
    lastLineDate: '2026-12-03', directions: ['outflow'], storekeepers: ['admin'],
  },
  {
    id: 'pm-2', permitNo: '1044', permitYear: 2026, permitDate: '2026-11-20', direction: 'outflow',
    status: 'approved', receiverName: 'عميل تجريبي', destinationName: null, storekeeperName: 'storekeeper',
    notes: null, version: 5, lineCount: 4, qtyTotal: '40.000', firstLineDate: '2026-11-20',
    lastLineDate: '2026-11-24', directions: ['outflow', 'return'], storekeepers: ['storekeeper', 'admin'],
  },
]

const MOCK_PERMIT_LINES: Record<string, PermitLine[]> = {
  // The permit that waits in the mock queue: two chambers, one document.
  'pm-q1': [
    { id: 'pq-1', position: 1, batchId: 'b-1', qty: '20.000', lineDate: '2026-12-08', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: null },
    { id: 'pq-2', position: 2, batchId: 'b-2', qty: '20.000', lineDate: '2026-12-08', direction: 'outflow', chamberCode: 'CH-3', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-02', expiryDate: '2027-03-14', conflictCode: null, movementId: null },
  ],
  'pm-1': [
    { id: 'pl-1', position: 1, batchId: 'b-1', qty: '30.000', lineDate: '2026-12-01', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: 'mv-1', storekeeperName: 'storekeeper' },
    { id: 'pl-2', position: 2, batchId: 'b-2', qty: '12.500', lineDate: '2026-12-02', direction: 'outflow', chamberCode: 'CH-2', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', productionDate: '2026-10-20', expiryDate: '2027-07-20', conflictCode: null, movementId: null },
    { id: 'pl-3', position: 3, batchId: 'b-3', qty: '30.000', lineDate: '2026-12-03', direction: 'outflow', chamberCode: 'CH-3', itemCode: 'FSH-03', itemNameAr: 'سمك فيليه', productionDate: '2026-09-15', expiryDate: '2027-03-15', conflictCode: null, movementId: null },
  ],
  'pm-2': [
    { id: 'pl-4', position: 1, batchId: 'b-1', qty: '40.000', lineDate: '2026-11-20', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: 'mv-1' },
  ],
}

function toPermit(row: Record<string, unknown>): PermitRecord {
  return {
    id: String(row.id ?? ''),
    permitNo: String(row.permitNo ?? ''),
    permitPassNo: (row.permitPassNo as string | null) ?? null,
    matchedOn: (row.matchedOn as 'permit' | 'pass' | null) ?? null,
    permitYear: Number(row.permitYear ?? 0),
    // A permit recorded through the old submission path has no date on its
    // header, but its lines are dated by the ledger. Showing nothing there made a
    // real dispatch look like an empty draft.
    permitDate: (row.permitDate as string | null) ?? (row.firstLineDate as string | null) ?? null,
    direction: (row.direction as PermitDirection | null) ?? null,
    status: (row.status as PermitStatus) ?? 'draft',
    receiverName: (row.receiverName as string | null) ?? null,
    destinationName: (row.destinationName as string | null) ?? null,
    storekeeperName: (row.storekeeperName as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    decisionReason: (row.decisionReason as string | null) ?? null,
    decidedAt: (row.decidedAt as string | null) ?? null,
    decidedByName: (row.decidedByName as string | null) ?? null,
    destinationId: (row.destinationId as string | null) ?? null,
    reversedLines: Number(row.reversedLines ?? 0),
    reversedAt: (row.reversedAt as string | null) ?? null,
    reversedBy: (row.reversedBy as string | null) ?? null,
    reversalReason: (row.reversalReason as string | null) ?? null,
    version: Number(row.version ?? 1),
    lineCount: Number(row.lineCount ?? 0),
    qtyTotal: String(row.qtyTotal ?? '0'),
    firstLineDate: (row.firstLineDate as string | null) ?? null,
    lastLineDate: (row.lastLineDate as string | null) ?? null,
    directions: Array.isArray(row.directions) ? (row.directions as string[]) : [],
    storekeepers: Array.isArray(row.storekeepers) ? (row.storekeepers as string[]) : [],
  }
}

export const fetchPermits = (
  query: {
    search?: string
    status?: string
    year?: number
    /** The permit date range, inclusive, and the direction of the stock. */
    from?: string
    to?: string
    direction?: string
    /** 1-based page; the register is 30 to a page. */
    page?: number
  } = {},
) => {
  const pageSize = 30
  if (isMock()) {
    const needle = (query.search ?? '').trim()
    const matched = MOCK_PERMITS.filter(
      (row) => needle === '' || row.permitNo.includes(needle) || (row.permitPassNo ?? '').includes(needle),
    ).map((row) => ({
      ...row,
      matchedOn: needle === '' ? null : row.permitNo.includes(needle) ? ('permit' as const) : ('pass' as const),
    }))
    const page = query.page ?? 1
    return Promise.resolve({
      rows: matched.slice((page - 1) * pageSize, page * pageSize),
      total: matched.length,
      page,
      pageSize,
    })
  }
  const params = new URLSearchParams()
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.status !== undefined) params.set('status', query.status)
  if (query.year !== undefined) params.set('year', String(query.year))
  if (query.from !== undefined && query.from !== '') params.set('from', query.from)
  if (query.to !== undefined && query.to !== '') params.set('to', query.to)
  if (query.direction !== undefined && query.direction !== '') params.set('direction', query.direction)
  params.set('page', String(query.page ?? 1))
  params.set('limit', String(pageSize))
  const qs = params.toString()
  return call<{
    data?: Array<Record<string, unknown>>
    total?: number
    page?: number
    pageSize?: number
  }>(`/permits?${qs}`).then((body) => ({
    rows: (body.data ?? []).map(toPermit),
    total: Number(body.total ?? 0),
    page: Number(body.page ?? query.page ?? 1),
    pageSize: Number(body.pageSize ?? pageSize),
  }))
}

export const fetchPermit = (id: string) => {
  if (isMock()) {
    return Promise.resolve({
      permit: MOCK_PERMITS.find((row) => row.id === id) ?? MOCK_PERMITS[0]!,
      lines: MOCK_PERMIT_LINES[id] ?? [],
    })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(`/permits/${id}`).then(
    (body) => ({
      permit: toPermit(body.permit),
      lines: (body.lines ?? []).map((row) => ({
        id: String(row.id ?? ''),
        position: Number(row.position ?? 0),
        batchId: String(row.batchId ?? ''),
        qty: String(row.qty ?? '0'),
        lineDate: (row.lineDate as string | null) ?? null,
        direction: (row.direction as PermitDirection | null) ?? null,
        chamberCode: String(row.chamberCode ?? ''),
        itemCode: String(row.itemCode ?? ''),
        itemNameAr: String(row.itemNameAr ?? ''),
        productionDate: (row.productionDate as string | null) ?? null,
        expiryDate: (row.expiryDate as string | null) ?? null,
        conflictCode: (row.conflictCode as string | null) ?? null,
        movementId: (row.movementId as string | null) ?? null,
        storekeeperName: (row.storekeeperName as string | null) ?? null,
      })),
    }),
  )
}

export const createPermit = (body: {
  permitNo: string
  permitDate: string
  direction: PermitDirection
  /** The destination row the header names, picked from the admin's list. */
  destinationId?: string
  receiverName?: string
}) => {
  if (isMock()) {
    const created: PermitRecord = {
      id: `pm-${Date.now()}`,
      permitNo: body.permitNo,
      permitYear: Number(body.permitDate.slice(0, 4)),
      permitDate: body.permitDate,
      direction: body.direction,
      status: 'draft',
      receiverName: body.receiverName ?? null,
      destinationName: null,
      storekeeperName: 'admin',
      notes: null,
      version: 1,
      lineCount: 0,
      qtyTotal: '0',
      firstLineDate: body.permitDate,
      lastLineDate: body.permitDate,
      directions: [body.direction],
      storekeepers: [],
    }
    MOCK_PERMITS.unshift(created)
    MOCK_PERMIT_LINES[created.id] = []
    return Promise.resolve({ permit: created, lines: [] })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>('/permits', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

export const addPermitLine = (
  permitId: string,
  body: { batchId: string; qty: number; lineDate?: string; direction: PermitDirection },
) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    const line: PermitLine = {
      id: `pl-${Date.now()}`,
      position: permit.lineCount + 1,
      batchId: body.batchId,
      qty: body.qty.toFixed(3),
      lineDate: permit.permitDate ?? body.lineDate ?? null,
      direction: body.direction,
      chamberCode: 'CH-1',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      productionDate: '2026-11-01',
      expiryDate: '2027-11-01',
      conflictCode: null,
      movementId: null,
    }
    MOCK_PERMIT_LINES[permitId] = [...(MOCK_PERMIT_LINES[permitId] ?? []), line]
    permit.lineCount += 1
    permit.qtyTotal = (Number(permit.qtyTotal) + body.qty).toFixed(3)
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId]! })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(
    `/permits/${permitId}/lines`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  ).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

/**
 * Sending a draft to the approver.
 *
 * The lines are already saved the moment each one is added, so this is the one
 * step that takes the document out of مسودة and into the approval queue.
 */
/** The note that stays with a permit. An empty text clears it. */
export const setPermitNote = (permitId: string, note: string) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.notes = note.trim() === '' ? null : note.trim()
    return Promise.resolve({ permit })
  }
  return call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/note`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ note }),
  }).then((result) => ({ permit: toPermit(result.permit) }))
}

export const submitPermit = (permitId: string) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.status = 'pending'
    return Promise.resolve({ permit })
  }
  return call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/submit`, { method: 'POST' }).then(
    (result) => ({ permit: toPermit(result.permit) }),
  )
}

/**
 * Taking a line off a draft permit.
 *
 * A draft line has not reached the ledger, so the row is deleted and the caller
 * reads the document again. A decided permit, or a line that already became a
 * movement, is refused by the server with a code the screen can translate.
 */
export const removePermitLine = (permitId: string, lineId: string) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    const lines = (MOCK_PERMIT_LINES[permitId] ?? []).filter((row) => row.id !== lineId)
    MOCK_PERMIT_LINES[permitId] = lines
    permit.lineCount = lines.length
    permit.qtyTotal = lines.reduce((sum, row) => sum + Number(row.qty), 0).toFixed(3)
    return Promise.resolve({ permit, lines })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(
    `/permits/${permitId}/lines/${lineId}`,
    { method: 'DELETE' },
  ).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

function toPermitLine(row: Record<string, unknown>): PermitLine {
  return {
    id: String(row.id ?? ''),
    position: Number(row.position ?? 0),
    batchId: String(row.batchId ?? ''),
    qty: String(row.qty ?? '0'),
    lineDate: (row.lineDate as string | null) ?? null,
    direction: (row.direction as PermitDirection | null) ?? null,
    chamberCode: String(row.chamberCode ?? ''),
    itemCode: String(row.itemCode ?? ''),
    itemNameAr: String(row.itemNameAr ?? ''),
    productionDate: (row.productionDate as string | null) ?? null,
    expiryDate: (row.expiryDate as string | null) ?? null,
    conflictCode: (row.conflictCode as string | null) ?? null,
    movementId: (row.movementId as string | null) ?? null,
    storekeeperName: (row.storekeeperName as string | null) ?? null,
  }
}

type PermitDetailBody = { permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }

function toPermitDetail(body: PermitDetailBody): { permit: PermitRecord; lines: PermitLine[] } {
  return { permit: toPermit(body.permit), lines: (body.lines ?? []).map(toPermitLine) }
}

/**
 * Correcting a permit that is still open.
 *
 * Only what he changed is sent: the server keeps every field the request leaves
 * out. A null destination or receiver clears it, which is a correction too.
 */
export const updatePermitHeader = (
  permitId: string,
  body: {
    permitNo?: string
    permitDate?: string
    destinationId?: string | null
    receiverName?: string | null
  },
) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    if (body.permitNo !== undefined) permit.permitNo = body.permitNo
    if (body.permitDate !== undefined) {
      permit.permitDate = body.permitDate
      permit.permitYear = Number(body.permitDate.slice(0, 4))
    }
    if (body.receiverName !== undefined) permit.receiverName = body.receiverName
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId] ?? [] })
  }
  return call<PermitDetailBody>(`/permits/${permitId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(toPermitDetail)
}

/**
 * Removing a permit the ledger never saw, so the number it holds is free again.
 *
 * The server refuses anything that wrote a movement; the screen only offers this
 * on a draft.
 */
export const deletePermit = (permitId: string) => {
  if (isMock()) {
    const index = MOCK_PERMITS.findIndex((row) => row.id === permitId)
    const removed = index >= 0 ? MOCK_PERMITS.splice(index, 1)[0] : undefined
    delete MOCK_PERMIT_LINES[permitId]
    return Promise.resolve({
      permitNo: removed?.permitNo ?? '',
      permitYear: removed?.permitYear ?? 0,
      lines: 0,
    })
  }
  return call<{ data: { permitNo: string; permitYear: number; lines: number } }>(`/permits/${permitId}`, {
    method: 'DELETE',
  }).then((body) => body.data)
}

/**
 * Undoing an approved permit in one action: every line reversed, one reason.
 *
 * A line already reversed on its own is left alone and counted, so the answer
 * says how much of the permit this call actually undid.
 */
export const reversePermit = (permitId: string, reason: string) => {
  if (isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId] ?? [], reversalIds: [], alreadyReversed: 0 })
  }
  return call<PermitDetailBody & { reversalIds: string[]; alreadyReversed: number }>(
    `/permits/${permitId}/reverse`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  ).then((body) => ({ ...toPermitDetail(body), reversalIds: body.reversalIds, alreadyReversed: body.alreadyReversed }))
}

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
  if (isMock()) {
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
    expiryDate?: string
    cursor?: string
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<BatchPage> => {
  if (isMock()) {
    const rows = MOCK_BATCH_RECORDS.filter(
      (row) =>
        (filters.itemId === undefined || row.itemId === filters.itemId) &&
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
  filters: { band?: string; hasStock?: boolean; itemId?: string; expiryDate?: string; limit?: number } = {},
): Promise<BatchRecord[]> => (await fetchBatchPage({ ...filters, limit: filters.limit ?? 200 })).rows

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
  if (isMock()) return Promise.resolve()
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
  if (isMock()) return Promise.resolve({ days: 60, rows: [] })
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
  if (isMock()) return Promise.resolve({ rows: MOCK_BATCH_MOVEMENTS[batchId] ?? [], nextCursor: null })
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

/**
 * الاستيراد: the workbook comes in as a preview first.
 *
 * A preview writes nothing to the live tables: it reads the file, cleans every
 * row, stores the result and reports what it found, so the same file can be
 * corrected and read again. Only the commit writes, and an undo removes exactly
 * what one run created.
 */
export interface ImportCounts {
  items: number
  chamberRows: number
  movementRows: number
  validMovements: number
  rejectedMovements: number
  validBatches: number
  rejectedBatches: number
  distinctPermits: number
  distinctDestinations: number
  distinctStorekeepers: number
}

export interface ImportCheck {
  name: string
  passed: boolean
  detail?: string
  /** The same check in Arabic; the screen shows it when the app is Arabic. */
  ar?: { title: string; expected: string; actual: string; rows: string[]; note?: string }
}

export interface ImportPreview {
  runId: string
  token: string
  expiresAt: string
  fileName: string
  counts: ImportCounts
  passed: number
  failed: number
  checks: ImportCheck[]
  storekeepers: Array<{ name: string; rows: number }>
  /** Rejections and warnings grouped by reason, from the server's own summary. */
  issues: ImportIssue[]
  /** Chambers the workbook names that the system does not have, and near misses. */
  chambers: {
    missing: Array<{ name: string; rows: number }>
    nearMisses: Array<{ name: string; rows: number; existingCode: string; existingName: string }>
  }
}

export interface ImportIssue {
  code: string
  severity: string
  count: number
  examples: string[]
  /** The same examples in Arabic, one per example. */
  examplesAr: string[]
}

export interface ImportRunRow {
  id: string
  status: string
  fileName: string
  byteSize: number
  createdAt: string
  committedAt: string | null
}

const MOCK_IMPORT_COUNTS: ImportCounts = {
  items: 24,
  chamberRows: 9,
  movementRows: 612,
  validMovements: 598,
  rejectedMovements: 14,
  validBatches: 214,
  rejectedBatches: 3,
  distinctPermits: 600,
  distinctDestinations: 11,
  distinctStorekeepers: 3,
}

const MOCK_IMPORT_RUNS: ImportRunRow[] = [
  { id: 'run-2', status: 'committed', fileName: 'سجل-الحركات.xlsx', byteSize: 512340, createdAt: '2026-12-01T09:12:00Z', committedAt: '2026-12-01T09:30:00Z' },
  { id: 'run-1', status: 'preview', fileName: 'سجل-الحركات-قديم.xlsx', byteSize: 498120, createdAt: '2026-11-28T18:02:00Z', committedAt: null },
]

export const previewImport = (file: File): Promise<ImportPreview> => {
  if (isMock()) {
    return Promise.resolve({
      runId: 'run-3',
      token: 'mock-token',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      fileName: file.name,
      counts: MOCK_IMPORT_COUNTS,
      passed: 6,
      failed: 1,
      checks: [
        { name: 'totals', passed: true, detail: 'كل عنبر يطابق مجموعه' },
        { name: 'balances', passed: false, detail: '3 دفعات برصيد سالب' },
      ],
      storekeepers: [
        { name: 'أمين المخزن (تجريبي)', rows: 402 },
        { name: 'مستلم ٢ (تجريبي)', rows: 210 },
      ],
      issues: [
        {
          code: 'WAREHOUSE_UNKNOWN',
          severity: 'blocking',
          count: 900,
          examples: ['chamber "عنبر ٧" is not in the register'],
          examplesAr: ['العنبر "عنبر ٧" غير موجود في السجل'],
        },
        { code: 'QTY_ZERO', severity: 'blocking', count: 12, examples: [], examplesAr: [] },
      ],
      chambers: {
        missing: [
          { name: 'عنبر 7', rows: 420 },
          { name: 'عنبر 8', rows: 310 },
        ],
        nearMisses: [{ name: 'عنبر الامل', rows: 12, existingCode: 'CH09', existingName: 'عنبر الأمل' }],
      },
    })
  }
  const form = new FormData()
  form.append('file', file)
  return fetch(`${API}/import/excel/preview`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body: form,
  }).then(async (response) => {
    if (response.status === 403) throw new Forbidden('forbidden')
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
    const body = (await response.json()) as Record<string, unknown>
    const summary = (body.summary ?? {}) as Record<string, unknown>
    const counts = (summary.counts ?? {}) as ImportCounts
    const reconciliation = (body.reconciliation ?? {}) as Record<string, unknown>
    return {
      runId: String(body.runId ?? ''),
      token: String(body.token ?? ''),
      expiresAt: String(body.expiresAt ?? ''),
      fileName: String(((summary.file ?? {}) as Record<string, unknown>).name ?? file.name),
      counts,
      passed: Number(reconciliation.passed ?? 0),
      failed: Number(reconciliation.failed ?? 0),
      // The server sends { code, title, pass, expected, actual }. The label comes
      // from the code (translated on screen); expected and actual are the numbers.
      checks: ((reconciliation.checks ?? []) as Array<Record<string, unknown>>).map((check) => ({
        name: String(check.code ?? check.name ?? ''),
        passed: Boolean(check.pass ?? check.passed ?? check.ok ?? false),
        detail:
          check.actual !== undefined
            ? `${String(check.expected ?? '')} | ${String(check.actual)}`
            : check.detail === undefined
              ? undefined
              : String(check.detail),
        ar: (() => {
          const ar = check.ar as Record<string, unknown> | undefined
          if (ar === undefined || ar === null) return undefined
          return {
            title: String(ar.title ?? ''),
            expected: String(ar.expected ?? ''),
            actual: String(ar.actual ?? ''),
            rows: ((ar.rows ?? []) as unknown[]).map((row) => String(row)),
            note: ar.note === undefined ? undefined : String(ar.note),
          }
        })(),
      })),
      issues: ((summary.issues ?? []) as Array<Record<string, unknown>>).map((row) => ({
        code: String(row.code ?? ''),
        severity: String(row.severity ?? ''),
        count: Number(row.count ?? 0),
        examples: ((row.examples ?? []) as Array<Record<string, unknown>>).map((example) => String(example.detail ?? '')),
        examplesAr: ((row.examples ?? []) as Array<Record<string, unknown>>).map((example) =>
          String(example.detailAr ?? example.detail ?? ''),
        ),
      })),
      storekeepers: ((summary.storekeepers ?? []) as Array<Record<string, unknown>>).map((row) => ({
        name: String(row.name ?? ''),
        rows: Number(row.rows ?? 0),
      })),
      chambers: {
        missing: (((summary.chambers ?? {}) as Record<string, unknown>).missing as Array<Record<string, unknown>> | undefined ?? []).map(
          (row) => ({ name: String(row.name ?? ''), rows: Number(row.rows ?? 0) }),
        ),
        nearMisses: (((summary.chambers ?? {}) as Record<string, unknown>).nearMisses as Array<Record<string, unknown>> | undefined ?? []).map(
          (row) => ({
            name: String(row.name ?? ''),
            rows: Number(row.rows ?? 0),
            existingCode: String(row.existingCode ?? ''),
            existingName: String(row.existingName ?? ''),
          }),
        ),
      },
    }
  })
}

/** Adds the chambers the preview listed as missing. Nothing is created until this is called. */
export const createImportChambers = (runId: string) => {
  if (isMock()) return Promise.resolve({ created: [{ id: 'c1', code: 'CH-1', name: 'عنبر 7' }], skipped: [] as string[] })
  return call<{ created: Array<{ id: string; code: string; name: string }>; skipped: string[] }>(
    `/import/runs/${encodeURIComponent(runId)}/create-chambers`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
  )
}

export const commitImport = (
  token: string,
  allowPartial = false,
  storekeeperMap: Record<string, string> = {},
) => {
  if (isMock()) return Promise.resolve({ runId: 'run-3', status: 'committed' })
  return call<Record<string, unknown>>('/import/excel/commit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, allowPartial, storekeeperMap }),
  })
}

/**
 * One page of the import runs, newest first, with the count.
 *
 * The endpoint used to answer a bare array capped at 20 with no cursor, so the
 * twenty-first run was unreachable. It now takes a page number and says how
 * many runs there are.
 */
export const fetchImportRuns = (params: { page?: number; limit?: number } = {}) => {
  const page = params.page ?? 1
  const limit = params.limit ?? 30
  if (isMock()) {
    return Promise.resolve({
      rows: MOCK_IMPORT_RUNS.slice((page - 1) * limit, page * limit),
      total: MOCK_IMPORT_RUNS.length,
    })
  }
  return call<{ data?: Array<Record<string, unknown>>; page?: { total?: number } }>(
    `/import/runs?limit=${limit}&page=${page}`,
  ).then((body) => ({
    rows: (body.data ?? []).map((row) => ({
      id: String(row.id ?? ''),
      status: String(row.status ?? ''),
      fileName: String(row.fileName ?? ''),
      byteSize: Number(row.byteSize ?? 0),
      createdAt: String(row.createdAt ?? ''),
      committedAt: (row.committedAt as string | null) ?? null,
    })),
    total: body.page?.total ?? 0,
  }))
}

export const undoImportRun = (runId: string) => {
  if (isMock()) return Promise.resolve({ undone: true })
  return call<Record<string, unknown>>(`/import/runs/${runId}/undo`, { method: 'POST' })
}

/**
 * حذف an attempt that never wrote anything: an upload that came back with errors
 * and stayed in the list. The server deletes its record and its staged rows and
 * refuses on anything that committed.
 */
export const discardImportRun = (runId: string) => {
  if (isMock()) return Promise.resolve({ deleted: true })
  return call<Record<string, unknown>>(`/import/runs/${runId}`, { method: 'DELETE' })
}

/**
 * تقارير الحركات وأمين المخزن.
 *
 * The movement report groups one way at a time over a date range, and always
 * carries its totals so a page of rows never has to be added up by hand. The
 * storekeeper report is counts by person over a period, written by user id so it
 * still answers for someone who has since been deactivated.
 */
export type MovementGroupBy = 'day' | 'item' | 'warehouse' | 'type' | 'destination'

export interface MovementReportRow {
  key: string
  /** The group as a person reads it: an item name, a chamber code, a date. */
  keyLabel: string
  inflow: number
  /** Cartons that came back into the chamber (type `return`). */
  returned: number
  outflow: number
  adjustmentIn: number
  adjustmentOut: number
  reversal: number
  net: number
}

export interface MovementReport {
  from: string
  to: string
  groupBy: MovementGroupBy
  rows: MovementReportRow[]
  totals: Omit<MovementReportRow, 'key' | 'keyLabel'>
}

export interface StorekeeperReport {
  userId: string
  from: string
  to: string
  /** Permits he recorded, by the permit's own date. */
  submissions: number
  /** Permits approved, by the day the decision was taken. */
  approvals: number
  /** Permits rejected, by the day the decision was taken. */
  rejections: number
  /** Permits still waiting for a decision, by the permit's own date. */
  pending: number
  /** Submissions that came back in conflict, by the day they arrived. */
  conflicted: number
  adjustments: number
  /** The permits behind `submissions`, one row each. */
  permits: StorekeeperReportPermit[]
}

export interface StorekeeperReportPermit {
  id: string
  permitNo: string
  permitDate: string | null
  status: string
  /** A row still waiting for a decision has no permit to open yet. */
  source: 'permit' | 'submission'
  qty: string
  lines: number
  items: string
  chambers: string
}

const MOCK_MOVEMENT_REPORT: MovementReport = {
  from: '2026-11-08',
  to: '2026-12-08',
  groupBy: 'day',
  rows: [
    {
      key: '2026-12-07',
      keyLabel: '2026-12-07',
      inflow: 0,
      returned: 0,
      outflow: 30,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      net: -30,
    },
    {
      key: '2026-12-05',
      keyLabel: '2026-12-05',
      inflow: 120,
      returned: 4,
      outflow: 0,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      net: 124,
    },
    {
      key: '2026-12-03',
      keyLabel: '2026-12-03',
      inflow: 0,
      returned: 0,
      outflow: 0,
      adjustmentIn: 9,
      adjustmentOut: 4,
      reversal: 0,
      net: 5,
    },
  ],
  totals: { inflow: 120, returned: 4, outflow: 30, adjustmentIn: 9, adjustmentOut: 4, reversal: 0, net: 99 },
}

const MOCK_STOREKEEPER_REPORT: StorekeeperReport = {
  userId: 'demo',
  from: '2026-11-08',
  to: '2026-12-08',
  submissions: 42,
  approvals: 38,
  rejections: 4,
  pending: 2,
  conflicted: 1,
  adjustments: 6,
  permits: [],
}

export const fetchMovementReport = (query: { from: string; to: string; groupBy: MovementGroupBy }) => {
  if (isMock()) return Promise.resolve({ ...MOCK_MOVEMENT_REPORT, from: query.from, to: query.to, groupBy: query.groupBy })
  const params = new URLSearchParams({ from: query.from, to: query.to, groupBy: query.groupBy })
  return call<MovementReport>(`/reports/movements?${params.toString()}`)
}

export const fetchStorekeeperReport = (userId: string, from: string, to: string) => {
  if (isMock()) return Promise.resolve({ ...MOCK_STOREKEEPER_REPORT, userId, from, to })
  const params = new URLSearchParams({ from, to })
  return call<StorekeeperReport>(`/reports/storekeeper/${userId}?${params.toString()}`)
}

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

// ---------------------------------------------------------------------------
// Where this account is signed in. A session is a refresh-token family: login
// starts one, rotation stays inside it, a revoke ends it.
// ---------------------------------------------------------------------------

export interface SessionRow {
  id: string
  deviceId: string | null
  userAgent: string | null
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  /** The session this browser is using right now. */
  current: boolean
}

export async function fetchSessions(): Promise<{ sessions: SessionRow[] }> {
  return call('/auth/sessions')
}

export async function revokeSession(id: string): Promise<{ revoked: boolean; current: boolean }> {
  return call(`/auth/sessions/${id}/revoke`, { method: 'POST' })
}

export async function fetchNotifications(): Promise<{ count: number; items: NotificationView[] }> {
  if (isMock()) return { count: MOCK_NOTIFICATIONS.length, items: MOCK_NOTIFICATIONS }
  return call('/notifications')
}

export async function dismissNotification(key: string): Promise<void> {
  if (isMock()) return
  await call('/notifications/dismiss', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ key }),
  })
  }

/** Adds a category. A fresh install has none, and items cannot be made without one. */
export const createDestination = (input: { nameAr: string; nameEn?: string }) =>
  isMock()
    ? Promise.resolve({})
    : call<unknown>('/destinations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })

export const updateDestination = (
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; isActive?: boolean },
) =>
  isMock()
    ? Promise.resolve({})
    : call<unknown>(`/destinations/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })

export const createCategory = (nameAr: string) =>
  isMock()
    ? Promise.resolve({})
    : call<unknown>('/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nameAr }),
      })

/**
 * The search box's one call.
 *
 * Three groups come back already narrowed to what this person may see, so the
 * box never holds a row the server would refuse to open. The groups are typed
 * apart rather than as one wide row, because a permit, an item and a batch say
 * different things and the box draws each one differently.
 */
export type SearchPermitHit = {
  id: string
  permitNo: string
  permitYear: number
  permitDate: string | null
  direction: PermitDirection | null
  status: string
  destinationName: string | null
  lineCount: number
}

export type SearchItemHit = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  categoryName: string
}

export type SearchBatchHit = {
  id: string
  itemId: string
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qtyOnHand: string
}

export type SearchHit = SearchPermitHit | SearchItemHit | SearchBatchHit

export type SearchResults = {
  query: string
  permits: SearchPermitHit[]
  items: SearchItemHit[]
  batches: SearchBatchHit[]
}

export async function searchAll(q: string): Promise<SearchResults> {
  return call<SearchResults>(`/search?q=${encodeURIComponent(q)}`)
}

/** What the reset would empty and what it keeps, so the screen can name it. */
export interface ResetScope {
  tables: string[]
  kept: string[]
}

export async function fetchResetScope(): Promise<ResetScope> {
  return call<ResetScope>('/settings/reset')
}

/**
 * The wipe. The password goes to the server, which checks it against this
 * account's own row: the browser never decides whether it was right.
 */
export async function resetEverything(password: string): Promise<{ dumpPath: string; dumpBytes: number }> {
  return call<{ dumpPath: string; dumpBytes: number }>('/settings/reset', {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

/** One item, everything about it: chambers, batches, movements. */
export interface ItemPageBody {
  item: { id: string; code: string; nameAr: string; nameEn: string | null; categoryName: string; unit: string }
  from: string | null
  to: string | null
  chambers: Array<{ warehouseId: string; code: string; nameAr: string; qty: number; batchCount: number }>
  batches: Array<{ batchId: string; chamberCode: string; productionDate: string; expiryDate: string; qty: number; daysRemaining: number; band: string }>
  movements: Array<{
    id: string
    movementDate: string
    type: string
    qty: number
    qtyDelta: number
    chamberCode: string
    productionDate: string
    expiryDate: string
    permitNo: string | null
    /** The permit this movement came from, so the row can open it. */
    permitId: string | null
    destinationName: string | null
    reason: string | null
  }>
  totals: { qty: number; batches: number; chambers: number }
}

/**
 * One item's page for the mock: the same shape the server answers with, built
 * from the fixtures above so the screen can be opened, screenshotted and read
 * by a screen reader without a database. It answers for any id, because the
 * mock has no ids of its own for the detail call.
 */
const MOCK_ITEM_PAGE: ItemPageBody = {
  item: { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', nameEn: 'Frozen chicken', categoryName: 'دواجن', unit: 'كرتونة' },
  from: null,
  to: null,
  chambers: [
    { warehouseId: 'w-3', code: 'CH-3', nameAr: 'عنبر ٣', qty: 173, batchCount: 2 },
    { warehouseId: 'w-1', code: 'CH-1', nameAr: 'عنبر ١', qty: 252, batchCount: 2 },
  ],
  batches: [
    { batchId: 'bt-1', chamberCode: 'CH-3', productionDate: '2026-11-01', expiryDate: '2027-11-01', qty: 180, daysRemaining: 318, band: 'green' },
    { batchId: 'bt-2', chamberCode: 'CH-3', productionDate: '2025-12-20', expiryDate: '2026-12-20', qty: -7, daysRemaining: 2, band: 'red' },
    { batchId: 'bt-5', chamberCode: 'CH-1', productionDate: '2026-11-01', expiryDate: '2027-11-01', qty: 240, daysRemaining: 318, band: 'green' },
    { batchId: 'bt-6', chamberCode: 'CH-1', productionDate: '2026-01-05', expiryDate: '2027-01-05', qty: 12, daysRemaining: 18, band: 'red' },
  ],
  movements: [
    {
      id: 'mv-1', movementDate: '2026-12-01', type: 'outflow', qty: 30, qtyDelta: -30,
      chamberCode: 'CH-1', productionDate: '2026-11-01', expiryDate: '2027-11-01',
      permitNo: '1043', permitId: 'pm-1', destinationName: 'مستلم تجريبي', reason: null,
    },
    {
      id: 'mv-2', movementDate: '2026-11-24', type: 'return', qty: 5, qtyDelta: 5,
      chamberCode: 'CH-3', productionDate: '2026-11-01', expiryDate: '2027-11-01',
      permitNo: '1044', permitId: 'pm-2', destinationName: 'عميل تجريبي', reason: null,
    },
    {
      id: 'mv-3', movementDate: '2026-11-20', type: 'adjustment', qty: 2, qtyDelta: -2,
      chamberCode: 'CH-1', productionDate: '2026-01-05', expiryDate: '2027-01-05',
      permitNo: null, permitId: null, destinationName: null, reason: 'تسوية جرد',
    },
  ],
  totals: { qty: 425, batches: 4, chambers: 2 },
}

export async function fetchItemOverview(id: string, from?: string, to?: string): Promise<ItemPageBody> {
  if (isMock()) return MOCK_ITEM_PAGE
  const query = new URLSearchParams()
  if (from !== undefined) query.set('from', from)
  if (to !== undefined) query.set('to', to)
  const tail = query.toString() === '' ? '' : `?${query.toString()}`
  return call<ItemPageBody>(`/items/${id}/detail${tail}`)
}
