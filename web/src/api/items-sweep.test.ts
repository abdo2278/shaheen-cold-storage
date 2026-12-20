/**
 * The item picker asks for every page, not just the first two hundred.
 *
 * fetchItemOptions used to call /items?limit=200 and take what came back, so a
 * catalogue past 200 items lost its tail in dispatch, in the chamber add form
 * and in the movements filter, with nothing on screen saying so. The sweep reads
 * the count the same answer carries, keeps going while there is more, and says
 * whether it reached the end.
 *
 * Node only: isMock() answers false without a window, so the real path runs and
 * `fetch` is stubbed here.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { setAccessToken } from './core'
import { fetchItemSweep } from './items'

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function stubPages(total: number, pageSize: number): { restore: () => void; calls: string[] } {
  const realFetch = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://127.0.0.1')
    calls.push(url.search)
    const limit = Number(url.searchParams.get('limit') ?? '30')
    const page = Number(url.searchParams.get('page') ?? '1')
    const start = (page - 1) * limit
    const rows = Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, index) => ({
      id: `item-${start + index}`,
      code: `I-${start + index}`,
      nameAr: `صنف ${start + index}`,
    }))
    return json({ data: rows, page: { total } })
  }) as typeof fetch
  return { restore: () => { globalThis.fetch = realFetch }, calls }
}

test('a catalogue past one page is read to the end, and every item is there', async () => {
  setAccessToken('token')
  const stub = stubPages(450, 200)
  try {
    const sweep = await fetchItemSweep({}, { pageLimit: 200 })
    assert.equal(sweep.rows.length, 450, 'all 450 items, not the first 200')
    assert.equal(sweep.total, 450)
    assert.equal(sweep.complete, true)
    assert.equal(stub.calls.length, 3, 'three pages: 200, 200, 50')
  } finally {
    stub.restore()
    setAccessToken(null)
  }
})

test('a sweep that stops at its page limit says so instead of pretending', async () => {
  setAccessToken('token')
  const stub = stubPages(900, 200)
  try {
    const sweep = await fetchItemSweep({}, { pageLimit: 200, maxPages: 2 })
    assert.equal(sweep.rows.length, 400)
    assert.equal(sweep.total, 900)
    assert.equal(sweep.complete, false, 'the screen can say "showing 400 of 900"')
  } finally {
    stub.restore()
    setAccessToken(null)
  }
})

test('a short page ends the sweep even when the count disagrees', async () => {
  setAccessToken('token')
  const stub = stubPages(120, 200)
  try {
    const sweep = await fetchItemSweep({}, { pageLimit: 200 })
    assert.equal(sweep.rows.length, 120)
    assert.equal(sweep.complete, true)
    assert.equal(stub.calls.length, 1)
  } finally {
    stub.restore()
    setAccessToken(null)
  }
})
