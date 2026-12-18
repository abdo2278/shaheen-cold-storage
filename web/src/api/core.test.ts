/**
 * The one refresh, tested where it can fail: five requests that all come back
 * 401 at the same moment.
 *
 * The server rotates the refresh token and revokes the family of a token that is
 * presented twice, so this is not a performance question: five refreshes log the
 * person out of his own app. The test stubs `fetch` and counts the refreshes.
 *
 * Node only: `isMock()` answers false without a `window`, so the client takes the
 * real path, which is the one that has the bug.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { call, refreshSession, setAccessToken } from './core'

const ME = { user: { id: 'u1', username: 'demo', fullName: 'Demo', role: 'admin' }, role: 'admin', warehouses: [], capabilities: [] }

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

test('five requests that expire together refresh once and all answer', async () => {
  const realFetch = globalThis.fetch
  let refreshes = 0
  let calls = 0
  setAccessToken('stale')
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/auth/refresh')) {
      refreshes += 1
      // Slow enough that the other four arrive while it is still in flight.
      await new Promise((resolve) => setTimeout(resolve, 10))
      return json(200, { accessToken: 'fresh' })
    }
    if (url.endsWith('/auth/me')) return json(200, ME)
    calls += 1
    const headers = new Headers(init?.headers)
    if (headers.get('authorization') !== 'Bearer fresh') return json(401, { error: { code: 'UNAUTHENTICATED' } })
    return json(200, { ok: url })
  }) as typeof fetch
  try {
    const answers = await Promise.all(['/a', '/b', '/c', '/d', '/e'].map((path) => call<{ ok: string }>(path)))
    assert.equal(refreshes, 1, 'one refresh for the whole burst')
    assert.equal(calls, 10, 'each request was asked twice: once refused, once replayed')
    assert.deepEqual(
      answers.map((answer) => answer.ok).sort(),
      ['/api/v1/a', '/api/v1/b', '/api/v1/c', '/api/v1/d', '/api/v1/e'],
    )
  } finally {
    globalThis.fetch = realFetch
    setAccessToken(null)
  }
})

test('a refresh that the server refuses is not asked for again from inside itself', async () => {
  const realFetch = globalThis.fetch
  let refreshes = 0
  setAccessToken('stale')
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/auth/refresh')) {
      refreshes += 1
      return json(200, { accessToken: 'still-bad' })
    }
    // The refreshed token does not open anything either: the old code asked for
    // another refresh from inside the refresh, which is a loop with no end.
    return json(401, { error: { code: 'UNAUTHENTICATED' } })
  }) as typeof fetch
  try {
    await assert.rejects(() => call('/a'))
    assert.equal(refreshes, 1)
    await assert.rejects(() => refreshSession())
    assert.equal(refreshes, 2, 'a direct call asks once more, and still no loop')
  } finally {
    globalThis.fetch = realFetch
    setAccessToken(null)
  }
})
