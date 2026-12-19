/**
 * The wipe's request, tested where it failed before: the body went out with no
 * content type, so the server read a bare string and refused every wipe with a
 * validation error the screen could only show as a failure. The screen cannot
 * see this; the request can.
 *
 * Node only: isMock() answers false without a window, so the real path runs.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { setAccessToken } from './core'
import { resetEverything } from './auth'

test('the wipe sends the password as JSON, with the content type that says so', async () => {
  const realFetch = globalThis.fetch
  let seen: { url: string; contentType: string | null; body: unknown } | null = null
  setAccessToken('token')
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    seen = {
      url: String(input),
      contentType: headers.get('content-type'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    }
    return new Response(JSON.stringify({ dumpPath: '/backups/x.sql.gz', dumpBytes: 10 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  try {
    const result = await resetEverything('secret-1')
    assert.equal(result.dumpPath, '/backups/x.sql.gz')
    assert.notEqual(seen, null)
    const request = seen as unknown as { url: string; contentType: string | null; body: { password?: string } }
    assert.ok(request.url.endsWith('/settings/reset'), request.url)
    assert.equal(request.contentType, 'application/json', 'the server parses this body as JSON or not at all')
    assert.deepEqual(request.body, { password: 'secret-1' })
  } finally {
    globalThis.fetch = realFetch
    setAccessToken(null)
  }
})
