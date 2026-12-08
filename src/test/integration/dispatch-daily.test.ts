/**
 * The owner's daily sheet: الصنف، تاريخ الإنتاج، وارد، صادر، مرتجع، إجمالي الكراتين.
 *
 * What matters here is that the day is complete and the columns add up: a type
 * that did not happen is a zero, two production dates of the same item are two
 * rows, and a movement on another day never leaks into this one.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let warehouseId: string
let itemId: string
let otherItemId: string

function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  otherItemId = (await createItem({ code: 'BEEF-02', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function post(path: string, payload: Record<string, unknown>) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/movements/${path}`,
    headers: authHeader(adminToken),
    payload,
  })
  assert.equal(response.statusCode, 201, JSON.stringify(response.json()))
  return response
}

describe('GET /reports/dispatch-daily', () => {
  test('one row per item and production date, zeros where a type did not happen, totals at the bottom', async () => {
    const oldBatch = await seedBatch({ warehouseId, itemId, productionDate: '2026-01-10', actorUserId: adminId })
    const newBatch = await seedBatch({ warehouseId, itemId, productionDate: '2026-06-10', actorUserId: adminId })
    const beefBatch = await seedBatch({
      warehouseId,
      itemId: otherItemId,
      productionDate: '2026-01-10',
      actorUserId: adminId,
    })

    await post('inflow', { batchId: oldBatch.id, qty: 40, movementDate: day(-1) })
    await post('outflow', { batchId: oldBatch.id, qty: 15, movementDate: day(-1), permitNo: '078/2026' })
    await post('inflow', { batchId: newBatch.id, qty: 10, movementDate: day(-1) })
    await post('return', { batchId: beefBatch.id, qty: 4, movementDate: day(-1) })
    // Another day entirely: it must not appear on this sheet.
    await post('inflow', { batchId: beefBatch.id, qty: 99, movementDate: day(-5) })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?date=${day(-1)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      date: string
      rows: Array<{ itemCode: string; productionDate: string; inflow: string; outflow: string; returned: string; total: string }>
      totals: { inflow: string; outflow: string; returned: string; total: string }
    }

    assert.equal(body.date, day(-1))
    assert.equal(body.rows.length, 3)
    const chickenOld = body.rows.find((row) => row.itemCode === 'CHK-01' && row.productionDate === '2026-01-10')!
    const chickenNew = body.rows.find((row) => row.itemCode === 'CHK-01' && row.productionDate === '2026-06-10')!
    const beef = body.rows.find((row) => row.itemCode === 'BEEF-02')!

    assert.equal(Number(chickenOld.inflow), 40)
    assert.equal(Number(chickenOld.outflow), 15)
    assert.equal(Number(chickenOld.returned), 0)
    assert.equal(Number(chickenOld.total), 55)

    assert.equal(Number(chickenNew.inflow), 10)
    assert.equal(Number(chickenNew.outflow), 0)
    assert.equal(Number(chickenNew.total), 10)

    assert.equal(Number(beef.returned), 4)
    assert.equal(Number(beef.inflow), 0, 'the other day does not leak in')
    assert.equal(Number(beef.total), 4)

    assert.equal(Number(body.totals.inflow), 50)
    assert.equal(Number(body.totals.outflow), 15)
    assert.equal(Number(body.totals.returned), 4)
    assert.equal(Number(body.totals.total), 69)
  })

  test('a day with no movement answers with an empty sheet, not an error', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?date=${day(-1)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as { rows: unknown[]; totals: { total: string } }
    assert.equal(body.rows.length, 0)
    assert.equal(Number(body.totals.total), 0)
  })
})

/**
 * A range is the same sheet repeated: one page per day that had movement.
 * A day in the middle with nothing in it is left out rather than printed
 * blank, and a caller that asks for one day still gets a single sheet.
 */
describe('GET /reports/dispatch-daily?from=&to=', () => {
  test('one sheet per day that moved, in date order, each complete on its own', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: '2026-01-10', actorUserId: adminId })

    await post('inflow', { batchId: batch.id, qty: 40, movementDate: day(-4) })
    await post('outflow', { batchId: batch.id, qty: 15, movementDate: day(-4), permitNo: '078/2026' })
    // Nothing at all on day -3 and -2.
    await post('inflow', { batchId: batch.id, qty: 7, movementDate: day(-1) })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-5)}&to=${day(0)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, JSON.stringify(response.json()))
    const body = response.json() as {
      from: string
      to: string
      days: Array<{
        date: string
        rows: Array<{ itemCode: string; inflow: string; outflow: string; total: string }>
        totals: { inflow: string; outflow: string; total: string }
      }>
    }

    assert.equal(body.from, day(-5))
    assert.equal(body.to, day(0))
    assert.deepEqual(
      body.days.map((sheet) => sheet.date),
      [day(-4), day(-1)],
      'only the days that moved, oldest first',
    )

    const first = body.days[0]!
    assert.equal(first.rows.length, 1)
    assert.equal(Number(first.totals.inflow), 40)
    assert.equal(Number(first.totals.outflow), 15)
    assert.equal(Number(first.totals.total), 55)

    const second = body.days[1]!
    assert.notDeepEqual(first.rows, second.rows, 'each day carries its own rows, not the first day repeated')
    assert.equal(second.rows.length, 1)
    assert.equal(Number(second.totals.inflow), 7)
    assert.equal(Number(second.totals.outflow), 0, 'the earlier day does not leak forward')
    assert.equal(Number(second.totals.total), 7)
  })

  test('a range with no movement answers with no days, not an error', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-9)}&to=${day(-5)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as { days: unknown[] }
    assert.deepEqual(body.days, [])
  })

  test('a range that ends before it starts is refused', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-1)}&to=${day(-5)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422)
  })

  test('a from without a to is refused rather than guessed at', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-5)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422)
  })

  test('a range longer than a quarter is refused, and the quarter itself is allowed', async () => {
    const tooLong = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-100)}&to=${day(0)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(tooLong.statusCode, 422)

    const atLimit = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?from=${day(-92)}&to=${day(0)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(atLimit.statusCode, 200, JSON.stringify(atLimit.json()))
  })

  test('one day still answers with a single sheet, not a list of one', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/dispatch-daily?date=${day(-1)}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200)
    const body = response.json() as { date?: string; days?: unknown }
    assert.equal(body.date, day(-1))
    assert.equal(body.days, undefined)
  })
})
