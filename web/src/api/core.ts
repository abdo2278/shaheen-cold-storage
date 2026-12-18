/**
 * The pieces every call needs: the base path, the session token, the error
 * classes, and the one `call()` that every module below goes through.
 */
import i18next from 'i18next'
import { createSharedRun } from '../once'

export const API = '/api/v1'

/**
 * Whether this build may answer from the fixtures at all.
 *
 * `?mock=1` exists for the visual suite and for looking at a screen without a
 * database. It also mounts a demo admin session and a set of invented balances,
 * so it must not exist in a build that serves the office: `import.meta.env.DEV`
 * is true under `vite` and false in `vite build`, and every mock branch in this
 * folder is written `MOCKS_ENABLED && isMock()` so the bundler can drop it, and
 * the fixtures it reads, out of the production download.
 */
export const MOCKS_ENABLED: boolean = typeof __SHAHEEN_DEV__ !== 'undefined' && __SHAHEEN_DEV__ === true

/**
 * `?mock=1` in a development build. A production build answers false for every
 * address, so the demo session and the fixtures cannot be reached there even by
 * someone who types the parameter himself.
 */
export const isMock = (): boolean =>
  MOCKS_ENABLED && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('mock')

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
export let accessToken: string | null = null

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

export function authHeaders(extra?: HeadersInit): Headers {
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

/**
 * A refresh that is running right now, and how many are inside it.
 *
 * The server rotates the refresh token and revokes the family of a token that is
 * presented twice, so two refreshes in flight at once log the person out. A
 * screen that fires six requests at the moment its access token expires used to
 * produce six refreshes; now the first one is shared and the other five wait for
 * it and then replay their own request.
 */
const sharedRefresh = createSharedRun<Me | null>()
/**
 * True only while the `me()` inside a refresh is asking.
 *
 * It is not "a refresh is running": every other request that expired at the same
 * moment must still join the shared refresh and replay itself. It is the one call
 * the refresh makes for itself that must not ask for a refresh, which would be a
 * refresh waiting on its own answer.
 */
let insideRefreshProbe = false

/**
 * One refresh, shared by every caller that is waiting for one.
 *
 * A caller that arrives while a refresh is in flight gets the same promise: it
 * does not send a second refresh, and it does not replay its request before the
 * new token is in hand.
 */
export function refreshOnce(): Promise<Me | null> {
  return sharedRefresh(() => refreshSession())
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
  insideRefreshProbe = true
  try {
    return await me()
  } finally {
    insideRefreshProbe = false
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
export function networkFailure(cause: unknown): ApiError {
  return new ApiError(0, 'NETWORK_FAILED', cause instanceof Error ? cause.message : String(cause))
}

export async function call<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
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
  // One shared refresh for every request that expired at the same moment. The
  // guard on `refreshing` is what keeps the `me()` inside the refresh from
  // asking for a refresh of its own, which would be a refresh waiting on itself.
  if (response.status === 401 && !retried && !isMock() && !insideRefreshProbe) {
    const refreshed = await refreshOnce().catch(() => null)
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
