/**
 * Inventory reads (plan section 7.10): stock, FEFO, expiry bands, summary and
 * the offline snapshot.
 *
 * The band test changes the red threshold in settings and expects the screen to
 * follow, which is the plan's "bands come from settings, not hard-coded".
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, ownerSql, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let warehouseId: string
let itemId: string

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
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
  itemId = (await createItem({ code: 'FEFO-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('GET /inventory/fefo', () => {
  test('offers the soonest expiry first and splits the quantity across batches', async () => {
    // 1 month of shelf life: produced 30 days ago expires in about a day,
    // produced 5 days ago expires in about 25 days.
    const soon = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(30),
      months: 1,
      qty: 4,
      actorUserId: adminId,
    })
    const later = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(5),
      months: 1,
      qty: 10,
      actorUserId: adminId,
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/fefo?warehouseId=${warehouseId}&itemId=${itemId}&qty=6`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { data: Array<{ id: string; suggestedQty: number }> }

    assert.equal(body.data[0]!.id, soon.id)
    assert.equal(body.data[0]!.suggestedQty, 4)
    assert.equal(body.data[1]!.id, later.id)
    assert.equal(body.data[1]!.suggestedQty, 2)
  })

  test('an item with no stock in that chamber gives an empty list', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/fefo?warehouseId=${warehouseId}&itemId=${itemId}&qty=1`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual((response.json() as { data: unknown[] }).data, [])
  })
})

describe('GET /inventory/expiry', () => {
  test('the band follows the settings, not a constant in the code', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(340),
      months: 12,
      qty: 5,
      actorUserId: adminId,
    })

    const before = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })
    const beforeRows = (before.json() as { data: Array<{ id: string; band: string }> }).data
    assert.equal(beforeRows[0]!.band, 'red')

    // An admin moves the red bound down to 5 days; the batch is about 25 days
    // out, so it can no longer be red.
    await ownerSql(`UPDATE settings SET value_json = '"5"'::jsonb WHERE key = 'expiry.thresholds.red'`)

    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })
    const afterRows = (after.json() as { data: Array<{ id: string; band: string }> }).data
    assert.equal(afterRows[0]!.id, batch.id)
    assert.equal(afterRows[0]!.band, 'orange')
  })

  test('filters by band', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(340), months: 12, qty: 5, actorUserId: adminId })

    const red = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}&band=red`,
      headers: authHeader(adminToken),
    })
    assert.equal((red.json() as { data: unknown[] }).data.length, 1)

    const ok = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/expiry?warehouseId=${warehouseId}&band=ok`,
      headers: authHeader(adminToken),
    })
    assert.equal((ok.json() as { data: unknown[] }).data.length, 0)
  })
})

describe('GET /inventory/stock and /inventory/summary', () => {
  test('stock lists only what is on hand, with its band', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 7, actorUserId: adminId })
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(9), qty: 0, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/stock?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    const rows = (response.json() as { data: Array<{ qtyOnHand: number; band: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.qtyOnHand, 7)
  })

  test('summary adds the cartons per chamber, item and band', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 7, actorUserId: adminId })
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(8), qty: 3, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/summary?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const rows = (response.json() as { data: Array<{ cartons: number; batches: number; warehouseCode: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.cartons, 10)
    assert.equal(rows[0]!.batches, 2)
    assert.equal(rows[0]!.warehouseCode, 'CH01')
  })
})

describe('GET /inventory/snapshot', () => {
  test('returns the chamber cache with the time it was taken', async () => {
    await seedBatch({ warehouseId, itemId, productionDate: daysAgo(10), qty: 4, actorUserId: adminId })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/inventory/snapshot?warehouseId=${warehouseId}`,
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as { asOf: string; batches: Array<{ qtyOnHand: number }> }
    assert.equal(typeof body.asOf, 'string')
    assert.equal(body.batches.length, 1)
    assert.equal(body.batches[0]!.qtyOnHand, 4)
    assert.match(response.headers['cache-control'] as string, /max-age=300/)
  })

  test('the chamber is required (422)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/inventory/snapshot',
      headers: authHeader(adminToken),
    })

    assert.equal(response.statusCode, 422)
  })
})
