/**
 * The item page: one product, its chambers, its batches and its movements.
 *
 * Two things must hold. The page's total has to be the stock report's total for
 * the same item on the same day, because two screens that disagree about what is
 * in a chamber are worse than one screen. And a storekeeper's page has to add up
 * to his own chambers only, so the page cannot become the by-id read that shows
 * him another chamber's stock.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let oneToken: string
let emptyToken: string
let chamberOne: string
let chamberTwo: string
let itemId: string
let otherItemId: string

type Detail = {
  item: { id: string; nameAr: string; code: string }
  from: string | null
  to: string | null
  chambers: Array<{ warehouseId: string; code: string; qty: number; batchCount: number }>
  batches: Array<{ batchId: string; productionDate: string; expiryDate: string; qty: number; band: string }>
  movements: Array<{ id: string; type: string; qtyDelta: number; chamberCode: string }>
  totals: { qty: number; batches: number; chambers: number }
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

async function makeBatch(warehouseId: string, item: string, qty: number, productionDate: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/batches',
    headers: authHeader(adminToken),
    payload: { warehouseId, itemId: item, productionDate, openingQty: qty },
  })
  assert.equal(response.statusCode, 201, response.body)
}

async function detail(id: string, token: string, range = ''): Promise<Detail> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/items/${id}/detail${range}`,
    headers: authHeader(token),
  })
  assert.equal(response.statusCode, 200, response.body)
  return response.json() as Detail
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken

  chamberOne = (await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })).id
  chamberTwo = (await createWarehouse({ code: 'CH02', nameAr: 'عنبر 2' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })).id
  otherItemId = (await createItem({ code: 'CHK-02', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' }))
    .id

  await createUser({ username: 'keeper0', role: 'storekeeper' })
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberOne] })
  emptyToken = (await loginAs(app, 'keeper0')).accessToken
  oneToken = (await loginAs(app, 'keeper1')).accessToken

  // Two chambers for the same item, made 30 and 40 days ago, plus a second item
  // in the same chamber so the page cannot pass by showing every batch it finds.
  await makeBatch(chamberOne, itemId, 10, daysAgo(30))
  await makeBatch(chamberTwo, itemId, 20, daysAgo(40))
  await makeBatch(chamberOne, otherItemId, 7, daysAgo(5))
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('item detail', () => {
  test('an admin sees both chambers, and the total is the stock report total', async () => {
    const body = await detail(itemId, adminToken)
    assert.equal(body.item.code, 'BEEF-01')
    assert.equal(body.chambers.length, 2)
    assert.deepEqual(
      body.chambers.map((row) => row.code).sort(),
      ['CH01', 'CH02'],
      'chambers come back by code, both of them',
    )
    assert.equal(body.totals.qty, 30)
    assert.equal(body.totals.batches, 2)
    assert.equal(body.totals.chambers, 2)
    assert.equal(body.batches.length, 2)
    assert.equal(body.movements.length, 2, 'one inflow per batch')

    const stock = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/stock?asOf=${today()}`,
      headers: authHeader(adminToken),
    })
    const rows = (stock.json() as { data: Array<{ itemId: string; qty: number }> }).data.filter(
      (row) => row.itemId === itemId,
    )
    const reportTotal = rows.reduce((sum, row) => sum + row.qty, 0)
    assert.equal(body.totals.qty, reportTotal, 'the page and the stock report must add up to the same number')
  })

  test('a storekeeper sees only his own chamber, and only its stock', async () => {
    const body = await detail(itemId, oneToken)
    assert.deepEqual(
      body.chambers.map((row) => row.code),
      ['CH01'],
      'the other chamber must not appear at all',
    )
    assert.equal(body.totals.qty, 10)
    assert.equal(body.totals.chambers, 1)
    assert.ok(
      body.movements.every((row) => row.chamberCode === 'CH01'),
      'no movement from a chamber he does not work in',
    )
  })

  test('a storekeeper with no chambers gets an empty page, not everything', async () => {
    const body = await detail(itemId, emptyToken)
    assert.deepEqual(body.chambers, [], 'zero chambers must mean zero stock, not all stock')
    assert.deepEqual(body.batches, [])
    assert.deepEqual(body.movements, [])
    assert.equal(body.totals.qty, 0)
  })

  test('the production-date range narrows chambers, batches and movements together', async () => {
    const all = await detail(itemId, adminToken)
    // The page lists batches by expiry; take the dates in order rather than
    // trusting the row order to say which one was made first.
    const dates = all.batches.map((row) => row.productionDate).sort()
    const older = dates[0]!
    const newest = dates[dates.length - 1]!

    // From the newer batch's own production date: only that one is in range.
    const from = await detail(itemId, adminToken, `?from=${newest}`)
    assert.equal(from.batches.length, 1)
    assert.equal(from.totals.qty, 10)
    assert.deepEqual(
      from.chambers.map((row) => row.code),
      ['CH01'],
      'a chamber with nothing in range does not appear',
    )
    assert.equal(from.movements.length, 1)

    // Up to the older one: also a single batch, from the other chamber.
    const to = await detail(itemId, adminToken, `?to=${older}`)
    assert.equal(to.batches.length, 1)
    assert.equal(to.totals.qty, 20)
    assert.deepEqual(
      to.chambers.map((row) => row.code),
      ['CH02'],
    )

    // A range that holds neither is an empty page with a zero total, not an error.
    const none = await detail(itemId, adminToken, '?from=2000-01-01&to=2000-01-02')
    assert.deepEqual(none.batches, [])
    assert.equal(none.totals.qty, 0)
    assert.equal(none.from, '2000-01-01', 'the range the page was asked for comes back with it')
  })

  test('an unknown item is a 404, and a bad date is refused', async () => {
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/items/00000000-0000-0000-0000-000000000000/detail',
      headers: authHeader(adminToken),
    })
    assert.equal(missing.statusCode, 404)

    const bad = await app.inject({
      method: 'GET',
      url: `/api/v1/items/${itemId}/detail?from=12-02-2026`,
      headers: authHeader(adminToken),
    })
    // The app answers a malformed field with 422 everywhere; what matters is
    // that it refuses the date instead of guessing at it.
    assert.equal(bad.statusCode, 422, 'a date that is not YYYY-MM-DD is refused rather than guessed at')
  })
})
