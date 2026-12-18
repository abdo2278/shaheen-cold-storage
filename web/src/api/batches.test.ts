/**
 * The batch picker's list, tested where the bug was: the first page of a list
 * that is longer than one page.
 *
 * `GET /batches` pages at 30 by default and at 200 at most, and the pickers used
 * to ask once, so an item whose batches sat past that page was missing from the
 * permit form and from the dispatch screen's item list.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { BATCH_PAGE_LIMIT, fetchBatchRecords, fetchBatchSweep } from './batches'

const row = (index: number) => ({
  id: `bt-${index}`,
  warehouseId: 'w-1',
  warehouseCode: 'CH-1',
  itemId: `it-${index % 40}`,
  itemCode: `CODE-${index % 40}`,
  itemNameAr: `صنف ${index % 40}`,
  itemNameEn: `Item ${index % 40}`,
  productionDate: '2026-11-01',
  expiryDate: '2027-11-01',
  shelfLifeMonths: 12,
  qtyOnHand: 10,
  band: 'ok',
})

/** A server holding `total` batches, answering one page per request. */
function stubServer(total: number) {
  const realFetch = globalThis.fetch
  const pages: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://127.0.0.1')
    const limit = Number(url.searchParams.get('limit') ?? 30)
    const page = Number(url.searchParams.get('page') ?? 1)
    pages.push(`${page}/${limit}`)
    const from = (page - 1) * limit
    const data = Array.from({ length: Math.max(0, Math.min(limit, total - from)) }, (_, index) => row(from + index))
    return new Response(JSON.stringify({ data, page: { total } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  return { pages, restore: () => (globalThis.fetch = realFetch) }
}

test('a list longer than one page is read to the end', async () => {
  const server = stubServer(294)
  try {
    const sweep = await fetchBatchSweep({ hasStock: true })
    assert.equal(sweep.rows.length, 294, 'every batch, not the first page')
    assert.equal(sweep.total, 294)
    assert.equal(sweep.complete, true)
    assert.deepEqual(server.pages, ['1/200', '2/200'])
    // The last page is short, and the walk stops there instead of asking again.
    assert.equal(server.pages.length, 2)
  } finally {
    server.restore()
  }
})

test('the dispatch stock list is every batch that holds stock', async () => {
  const server = stubServer(294)
  try {
    // No limit: the screens that show a list, not a page. This used to be capped
    // at 200, so the items whose batches sat past that page were not offered.
    const rows = await fetchBatchRecords({ hasStock: true })
    assert.equal(rows.length, 294)
    assert.equal(rows.at(-1)?.id, 'bt-293')
  } finally {
    server.restore()
  }
})

test('a caller that asks for one page gets one page', async () => {
  const server = stubServer(294)
  try {
    const rows = await fetchBatchRecords({ hasStock: true, limit: BATCH_PAGE_LIMIT })
    assert.equal(rows.length, 200)
    assert.deepEqual(server.pages, ['1/200'])
  } finally {
    server.restore()
  }
})

test('a short page ends the walk even when the count claims more', async () => {
  const realFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = (async () => {
    requests += 1
    // A count that disagrees with the rows must not send the walk round again.
    return new Response(JSON.stringify({ data: [row(0)], page: { total: 900 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  try {
    const sweep = await fetchBatchSweep({ hasStock: true })
    assert.equal(requests, 1)
    assert.equal(sweep.rows.length, 1)
    assert.equal(sweep.complete, true)
  } finally {
    globalThis.fetch = realFetch
  }
})
