/**
 * Signing in, the session, and the two settings that only an admin may
 * change: who I am, and putting the database back to nothing.
 */
import { MOCKS_ENABLED, API, ApiError, PasswordChangeRequired, WeakPassword, accessToken, authHeaders, call, isMock, me, networkFailure, refreshSession, setAccessToken } from './core'
import type { Me } from './core'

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
  if (MOCKS_ENABLED && isMock()) return true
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
  if (MOCKS_ENABLED && isMock()) return password === 'demo' ? 'ok' : 'wrong'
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

export async function logout(): Promise<void> {
  try {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: authHeaders() })
  } finally {
    setAccessToken(null)
  }
}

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
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  })
}
